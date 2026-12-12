import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Copy, Mail, MonitorUp, ScreenShare, ShieldCheck, StopCircle, Tv2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { getErrorMessage } from '../api/client';
import {
  createScreenShare, endScreenShare, getOwnerSignals, pairScreenShare,
  getViewerSignals, sendOwnerSignal, sendViewerSignal
} from '../api/screenShares';

const NETWORK_HELP = 'Could not connect across this network. Make sure both devices use the public app URL and configure a TURN relay on the API server.';

function hasTurnRelay(iceServers = []) {
  return iceServers.some((server) => {
    const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
    return urls.some((url) => url?.startsWith('turn:') || url?.startsWith('turns:'));
  });
}

function getCursorPosition(event, video) {
  if (!video?.videoWidth || !video.videoHeight) return null;
  const rect = video.getBoundingClientRect();
  const scale = Math.min(rect.width / video.videoWidth, rect.height / video.videoHeight);
  const contentWidth = video.videoWidth * scale;
  const contentHeight = video.videoHeight * scale;
  const x = event.clientX - rect.left - (rect.width - contentWidth) / 2;
  const y = event.clientY - rect.top - (rect.height - contentHeight) / 2;
  if (x < 0 || y < 0 || x > contentWidth || y > contentHeight) return null;
  return { x: x / contentWidth, y: y / contentHeight };
}

function updateCursorLayer(video, wrapper, layer) {
  if (!video?.videoWidth || !video.videoHeight || !wrapper || !layer) return;
  const videoRect = video.getBoundingClientRect();
  const wrapperRect = wrapper.getBoundingClientRect();
  const scale = Math.min(videoRect.width / video.videoWidth, videoRect.height / video.videoHeight);
  const width = video.videoWidth * scale;
  const height = video.videoHeight * scale;
  layer.style.left = `${videoRect.left - wrapperRect.left + (videoRect.width - width) / 2}px`;
  layer.style.top = `${videoRect.top - wrapperRect.top + (videoRect.height - height) / 2}px`;
  layer.style.width = `${width}px`;
  layer.style.height = `${height}px`;
}

function sendCursor(channel, position) {
  if (!channel || channel.readyState !== 'open' || channel.bufferedAmount > 16_384) return;
  channel.send(JSON.stringify({ type: 'cursor', position }));
}

async function copyText(value) {
  await navigator.clipboard.writeText(value);
}

export default function ScreenSharePage() {
  const [session, setSession] = useState(null);
  const [status, setStatus] = useState('idle');
  const [busy, setBusy] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [connectionError, setConnectionError] = useState('');
  const previewRef = useRef(null);
  const previewWrapRef = useRef(null);
  const cursorLayerRef = useRef(null);
  const sessionRef = useRef(null);
  const peerRef = useRef(null);
  const cursorChannelRef = useRef(null);
  const streamRef = useRef(null);
  const pendingLocalCandidates = useRef([]);
  const pendingRemoteCandidates = useRef([]);
  const publishedOffer = useRef(false);
  const [viewerCursor, setViewerCursor] = useState(null);

  const stopSharing = async () => {
    const activeSession = sessionRef.current;
    sessionRef.current = null;
    peerRef.current?.close();
    peerRef.current = null;
    cursorChannelRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    pendingLocalCandidates.current = [];
    pendingRemoteCandidates.current = [];
    publishedOffer.current = false;
    setViewerCursor(null);
    setSession(null);
    setStatus('idle');
    if (activeSession) {
      try {
        await endScreenShare(activeSession.sessionId);
      } catch (error) {
        toast.error(getErrorMessage(error));
      }
    }
  };

  const startSharing = async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      toast.error('Screen sharing requires a supported browser and a secure connection (HTTPS or localhost).');
      return;
    }
    setBusy(true);
    let createdSession;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      streamRef.current = stream;
      if (previewRef.current) previewRef.current.srcObject = stream;
      createdSession = await createScreenShare();
      sessionRef.current = createdSession;
      const peer = new RTCPeerConnection({ iceServers: createdSession.iceServers });
      peerRef.current = peer;
      const cursorChannel = peer.createDataChannel('viewer-cursor', { ordered: false, maxRetransmits: 0 });
      cursorChannelRef.current = cursorChannel;
      cursorChannel.onclose = () => setViewerCursor(null);
      cursorChannel.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          const position = message?.position;
          if (message?.type !== 'cursor') return;
          if (
            position === null
            || (Number.isFinite(position?.x) && position.x >= 0 && position.x <= 1
              && Number.isFinite(position?.y) && position.y >= 0 && position.y <= 1)
          ) {
            setViewerCursor(position);
          }
        } catch (error) {
          console.warn('Ignoring an invalid viewer cursor update:', error);
        }
      };
      stream.getTracks().forEach((track) => peer.addTrack(track, stream));
      peer.onconnectionstatechange = () => {
        if (peer.connectionState === 'connected') {
          setStatus('connected');
          setConnectionError('');
        }
        else if (peer.connectionState === 'failed') {
          setStatus('failed');
          setConnectionError(NETWORK_HELP);
        } else if (peer.connectionState === 'disconnected') {
          setViewerCursor(null);
          setStatus('waiting');
        }
      };
      peer.onicecandidate = (event) => {
        if (!event.candidate) return;
        const candidate = event.candidate.toJSON();
        if (!publishedOffer.current) {
          pendingLocalCandidates.current.push(candidate);
          return;
        }
        sendOwnerSignal(createdSession.sessionId, 'candidate', candidate)
          .catch((error) => toast.error(getErrorMessage(error)));
      };
      stream.getVideoTracks()[0].addEventListener('ended', stopSharing, { once: true });
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await sendOwnerSignal(createdSession.sessionId, 'offer', peer.localDescription.toJSON());
      publishedOffer.current = true;
      for (const candidate of pendingLocalCandidates.current.splice(0)) {
        await sendOwnerSignal(createdSession.sessionId, 'candidate', candidate);
      }
      setSession(createdSession);
      setConnectionError('');
      setStatus('waiting');
    } catch (error) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      peerRef.current?.close();
      peerRef.current = null;
      cursorChannelRef.current = null;
      if (createdSession) {
        try {
          await endScreenShare(createdSession.sessionId);
        } catch (endError) {
          console.error('Could not end the failed screen-share session:', endError);
        }
      }
      sessionRef.current = null;
      pendingLocalCandidates.current = [];
      pendingRemoteCandidates.current = [];
      publishedOffer.current = false;
      setViewerCursor(null);
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!session) return undefined;
    let active = true;
    let timer;
    const connectionTimer = window.setTimeout(() => {
      if (peerRef.current?.connectionState !== 'connected') {
        setStatus('failed');
        setConnectionError(NETWORK_HELP);
      }
    }, 30_000);
    let cursor = 0;
    const poll = async () => {
      try {
        const result = await getOwnerSignals(session.sessionId, cursor);
        cursor = result.nextSequence;
        for (const event of result.events) {
          const peer = peerRef.current;
          if (!peer || !active) return;
          if (event.type === 'answer' && !peer.remoteDescription) {
            await peer.setRemoteDescription(event.payload);
            for (const candidate of pendingRemoteCandidates.current.splice(0)) {
              await peer.addIceCandidate(candidate);
            }
          } else if (event.type === 'candidate') {
            if (peer.remoteDescription) await peer.addIceCandidate(event.payload);
            else pendingRemoteCandidates.current.push(event.payload);
          }
        }
      } catch (error) {
        if (active) {
          toast.error(getErrorMessage(error));
          await stopSharing();
          return;
        }
      }
      if (active) timer = window.setTimeout(poll, 1200);
    };
    poll();
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.clearTimeout(connectionTimer);
    };
  }, [session]);

  useEffect(() => {
    if (previewRef.current && streamRef.current) {
      previewRef.current.srcObject = streamRef.current;
    }
  }, [session]);

  useEffect(() => {
    if (!session) return undefined;
    const video = previewRef.current;
    const wrapper = previewWrapRef.current;
    const layer = cursorLayerRef.current;
    if (!video || !wrapper || !layer) return undefined;
    const update = () => updateCursorLayer(video, wrapper, layer);
    const observer = new ResizeObserver(update);
    observer.observe(wrapper);
    video.addEventListener('loadedmetadata', update);
    update();
    return () => {
      observer.disconnect();
      video.removeEventListener('loadedmetadata', update);
    };
  }, [session]);

  useEffect(() => () => {
    peerRef.current?.close();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    const activeSession = sessionRef.current;
    if (activeSession) endScreenShare(activeSession.sessionId).catch((error) => {
      console.error('Could not end the screen-share session:', error);
    });
  }, []);

  const copyCode = async () => {
    try {
      await copyText(session.code);
      toast.success('Pairing code copied');
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  };

  const emailPairingDetails = (event) => {
    event.preventDefault();
    const viewerUrl = localOnlyOrigin
      ? `http://<HOST-PC-LAN-IP>:5173/watch?code=${encodeURIComponent(session.code)}`
      : `${window.location.origin}/watch?code=${encodeURIComponent(session.code)}`;
    const subject = encodeURIComponent('Join my Cloudspace screen share');
    const instructions = localOnlyOrigin
      ? `On the same Wi-Fi as my PC, open ${viewerUrl}. Replace HOST-PC-LAN-IP with my PC's Wi-Fi IPv4 address (shown by running ipconfig on the PC). The code is prefilled and expires in 15 minutes.`
      : `Open ${viewerUrl} on your device. The code is prefilled and expires in 15 minutes.`;
    const body = encodeURIComponent(instructions);
    window.location.href = `mailto:${encodeURIComponent(recipientEmail.trim())}?subject=${subject}&body=${body}`;
    toast.success('Email draft opened. Review and send it to the other device.');
  };

  const localOnlyOrigin = ['localhost', '127.0.0.1'].includes(window.location.hostname);

  return <section className="screen-share-page">
    <div className="page-heading">
      <div>
        <h1>Screen Share</h1>
        <p>Choose whether to share your screen or connect to someone else’s.</p>
      </div>
    </div>
    {!session ? <div className="screen-share-choice-grid">
      <article className="screen-share-choice">
        <span className="screen-share-icon"><MonitorUp size={25} /></span>
        <h2>Share your screen</h2>
        <p>Start a live share and invite someone to watch with an email link or an 8-digit pairing code.</p>
        <button type="button" className="btn-primary mt-5" onClick={startSharing} disabled={busy}>
          <ScreenShare size={16} /> {busy ? 'Starting…' : 'Start screen share'}
        </button>
        <div className="screen-share-note"><ShieldCheck size={16} /><span>Your browser asks you to choose what to share. You can stop sharing at any time.</span></div>
      </article>
      <article className="screen-share-choice">
        <span className="screen-share-icon"><Tv2 size={25} /></span>
        <h2>Connect to a screen</h2>
        <p>Enter the pairing code from the sharer, or open the invitation link they sent to your email.</p>
        <Link to="/watch" className="btn-secondary mt-5">
          Connect to a screen <ArrowRight size={16} />
        </Link>
      </article>
    </div> : <div className="screen-share-grid">
      <div className="screen-share-card">
        <span className="screen-share-icon"><Tv2 size={24} /></span>
        <h2>{status === 'connected' ? 'Viewer connected' : status === 'failed' ? 'Connection failed' : 'Ready to pair'}</h2>
        <p>On the other device, open <a className="font-semibold text-brand-600 underline" href="/watch">Watch a screen</a>, then enter this code:</p>
        <div className="pair-code"><span>{session.code}</span><button type="button" className="icon-button" aria-label="Copy pairing code" onClick={copyCode}><Copy size={17} /></button></div>
        <p className="screen-share-hint">The code works once and expires in 15 minutes. Keep this page open while sharing. Both devices must be able to access this app; remote use requires a public HTTPS deployment.</p>
        <p className="screen-share-hint">The viewer can point at content with a visual cursor shown here. It cannot click, select files, or control your computer.</p>
        {!hasTurnRelay(session.iceServers) && <p className="mt-2 text-xs leading-5 text-amber-700">No TURN relay is configured. Different networks may block the direct video connection.</p>}
        {connectionError && <p className="mt-3 text-xs leading-5 text-rose-600" role="alert">{connectionError}</p>}
        <form className="mt-4 flex w-full flex-wrap gap-2" onSubmit={emailPairingDetails}>
          <input type="email" className="text-field min-w-0 flex-1" value={recipientEmail} onChange={(event) => setRecipientEmail(event.target.value)} placeholder="Other device’s email address" aria-label="Other device email address" required />
          <button type="submit" className="btn-secondary"><Mail size={15} /> Email code</button>
        </form>
        {localOnlyOrigin && <p className="mt-3 text-xs leading-5 text-amber-700">For another device on the same Wi-Fi, open the email link after replacing HOST-PC-LAN-IP with this PC’s Wi-Fi IPv4 address (run ipconfig on this PC). For devices outside your network, deploy the app to a public HTTPS address and configure TURN.</p>}
        <button type="button" className="btn-danger mt-5" onClick={stopSharing}><StopCircle size={16} /> Stop sharing</button>
      </div>
      <div className="screen-share-preview" ref={previewWrapRef}>
        <video ref={previewRef} autoPlay muted playsInline />
        <div ref={cursorLayerRef} className="screen-share-cursor-layer" aria-hidden="true">
          {viewerCursor && <span className="screen-share-cursor" style={{ left: `${viewerCursor.x * 100}%`, top: `${viewerCursor.y * 100}%` }}>Viewer</span>}
        </div>
        <span>{status === 'connected' ? 'Live to another device' : 'Your screen preview'}</span>
      </div>
    </div>}
  </section>;
}

export function ScreenShareViewerPage() {
  const [code, setCode] = useState(() => {
    const invitationCode = new URLSearchParams(window.location.search).get('code') || '';
    return /^\d{8}$/.test(invitationCode) ? invitationCode : '';
  });
  const [pair, setPair] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem('cloudspace-screen-share-viewer') || 'null');
    } catch {
      return null;
    }
  });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('waiting');
  const [error, setError] = useState('');
  const videoRef = useRef(null);
  const videoWrapRef = useRef(null);
  const cursorLayerRef = useRef(null);
  const peerRef = useRef(null);
  const cursorChannelRef = useRef(null);
  const pendingLocalCandidates = useRef([]);
  const pendingRemoteCandidates = useRef([]);
  const publishedAnswer = useRef(false);
  const cursorPositionRef = useRef(null);
  const cursorFrameRef = useRef(null);
  const [cursorPosition, setCursorPosition] = useState(null);

  const join = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const joined = await pairScreenShare(code.trim());
      sessionStorage.setItem('cloudspace-screen-share-viewer', JSON.stringify(joined));
      setPair(joined);
      setStatus('waiting');
      setCode('');
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const leave = () => {
    peerRef.current?.close();
    peerRef.current = null;
    cursorChannelRef.current = null;
    cursorPositionRef.current = null;
    if (cursorFrameRef.current !== null) cancelAnimationFrame(cursorFrameRef.current);
    cursorFrameRef.current = null;
    setCursorPosition(null);
    pendingLocalCandidates.current = [];
    pendingRemoteCandidates.current = [];
    publishedAnswer.current = false;
    sessionStorage.removeItem('cloudspace-screen-share-viewer');
    setPair(null);
    setStatus('waiting');
    setError('');
  };

  useEffect(() => {
    if (!pair) return undefined;
    let active = true;
    let timer;
    let cursor = 0;
    const peer = new RTCPeerConnection({ iceServers: pair.iceServers });
    const connectionTimer = window.setTimeout(() => {
      if (peer.connectionState !== 'connected') {
        setStatus('error');
        setError(NETWORK_HELP);
      }
    }, 30_000);
    peerRef.current = peer;
    peer.ondatachannel = (event) => {
      if (event.channel.label !== 'viewer-cursor') return;
      cursorChannelRef.current = event.channel;
      event.channel.onopen = () => sendCursor(event.channel, cursorPositionRef.current);
      event.channel.onclose = () => {
        if (cursorChannelRef.current === event.channel) cursorChannelRef.current = null;
      };
    };
    peer.ontrack = (event) => {
      if (videoRef.current) videoRef.current.srcObject = event.streams[0];
      setStatus('connected');
    };
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === 'connected') {
        setStatus('connected');
        setError('');
      }
      else if (peer.connectionState === 'failed') {
        setStatus('error');
        setError(NETWORK_HELP);
      } else if (peer.connectionState === 'disconnected') setStatus('waiting');
    };
    peer.onicecandidate = (event) => {
      if (!event.candidate) return;
      const candidate = event.candidate.toJSON();
      if (!publishedAnswer.current) {
        pendingLocalCandidates.current.push(candidate);
        return;
      }
      sendViewerSignal(pair.sessionId, pair.viewerToken, 'candidate', candidate)
        .catch((cause) => { if (active) setError(getErrorMessage(cause)); });
    };

    const poll = async () => {
      try {
        const result = await getViewerSignals(pair.sessionId, pair.viewerToken, cursor);
        cursor = result.nextSequence;
        for (const event of result.events) {
          if (!active) return;
          if (event.type === 'offer' && !peer.remoteDescription) {
            await peer.setRemoteDescription(event.payload);
            for (const candidate of pendingRemoteCandidates.current.splice(0)) {
              await peer.addIceCandidate(candidate);
            }
            const answer = await peer.createAnswer();
            await peer.setLocalDescription(answer);
            await sendViewerSignal(pair.sessionId, pair.viewerToken, 'answer', peer.localDescription.toJSON());
            publishedAnswer.current = true;
            for (const candidate of pendingLocalCandidates.current.splice(0)) {
              await sendViewerSignal(pair.sessionId, pair.viewerToken, 'candidate', candidate);
            }
          } else if (event.type === 'candidate') {
            if (peer.remoteDescription) await peer.addIceCandidate(event.payload);
            else pendingRemoteCandidates.current.push(event.payload);
          }
        }
      } catch (cause) {
        if (active) {
          setError(getErrorMessage(cause));
          setStatus('error');
          return;
        }
      }
      if (active) timer = window.setTimeout(poll, 1200);
    };
    poll();
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.clearTimeout(connectionTimer);
      peer.close();
      peerRef.current = null;
      cursorChannelRef.current = null;
    };
  }, [pair]);

  useEffect(() => {
    if (!pair) return undefined;
    const video = videoRef.current;
    const wrapper = videoWrapRef.current;
    const layer = cursorLayerRef.current;
    if (!video || !wrapper || !layer) return undefined;
    const update = () => updateCursorLayer(video, wrapper, layer);
    const observer = new ResizeObserver(update);
    observer.observe(wrapper);
    video.addEventListener('loadedmetadata', update);
    update();
    return () => {
      observer.disconnect();
      video.removeEventListener('loadedmetadata', update);
    };
  }, [pair]);

  const handlePointerMove = (event) => {
    const position = getCursorPosition(event, videoRef.current);
    if (!position) {
      if (cursorPositionRef.current) handlePointerLeave();
      return;
    }
    cursorPositionRef.current = position;
    setCursorPosition(position);
    if (cursorFrameRef.current !== null) return;
    cursorFrameRef.current = requestAnimationFrame(() => {
      cursorFrameRef.current = null;
      sendCursor(cursorChannelRef.current, cursorPositionRef.current);
    });
  };

  const handlePointerLeave = () => {
    cursorPositionRef.current = null;
    setCursorPosition(null);
    if (cursorFrameRef.current !== null) cancelAnimationFrame(cursorFrameRef.current);
    cursorFrameRef.current = null;
    sendCursor(cursorChannelRef.current, null);
  };

  return <main className="watch-screen-page">
    <section className="watch-screen-card">
      <div className="flex items-center gap-3"><span className="screen-share-icon"><Tv2 size={23} /></span><div><h1>Watch a screen</h1><p>Enter the pairing code or open an invitation link received by email.</p></div></div>
      {!pair ? <form className="mt-6" onSubmit={join}>
        <label className="field-label">8-digit pairing code
          <input className="text-field mt-2 w-full text-center text-lg tracking-[0.35em]" inputMode="numeric" pattern="[0-9]{8}" maxLength={8} autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 8))} required />
        </label>
        {error && <p className="mt-3 text-sm text-rose-600" role="alert">{error}</p>}
        <button type="submit" className="btn-primary mt-4 w-full" disabled={busy || code.length !== 8}>{busy ? 'Connecting…' : 'Connect'}</button>
      </form> : <>
        <div
          className="watch-screen-video-wrap mt-6"
          ref={videoWrapRef}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          aria-label="Shared screen. Move the pointer here to point something out to the sharer."
        >
          <video ref={videoRef} autoPlay playsInline controls />
          <div ref={cursorLayerRef} className="screen-share-cursor-layer" aria-hidden="true">
            {cursorPosition && <span className="screen-share-cursor screen-share-cursor-local" style={{ left: `${cursorPosition.x * 100}%`, top: `${cursorPosition.y * 100}%` }}>You</span>}
          </div>
          {status !== 'connected' && <div className="watch-screen-overlay">{status === 'error' ? error : !hasTurnRelay(pair.iceServers) ? 'No TURN relay is configured; different networks may be unable to connect.' : 'Waiting for the shared screen…'}</div>}
        </div>
        <div className="mt-4 flex items-center justify-between gap-3"><p className="text-xs text-slate-500">{status === 'connected' ? 'Connected live' : 'Connecting securely…'}{status === 'connected' && <span className="ml-2">Move here to point something out; this does not control the shared computer.</span>}</p><button type="button" className="btn-secondary" onClick={leave}>Leave</button></div>
      </>}
    </section>
  </main>;
}
