// Loaded only when the user chooses on-device English transcription.
const modelUrl = 'https://ccoreilly.github.io/vosk-browser/models/vosk-model-small-en-us-0.15.tar.gz';
let loading;
let users = 0;
let release;

function load() {
  if (!loading) {
    loading = import('vosk-browser').then(module => (module.createModel || module.default.createModel)(modelUrl, -1))
      .catch(error => { loading = null; throw error; });
  }
  return loading;
}

export const localAvailable = Boolean(navigator.mediaDevices?.getUserMedia && window.AudioContext && window.AudioWorkletNode && window.WebAssembly);

export class LocalSpeech {
  start() {
    clearTimeout(release);
    users++;
    this.open().catch(error => {
      if (!this.closed) this.onerror({ error: error.name === 'NotAllowedError' ? 'not-allowed'
        : error.name === 'NotFoundError' ? 'audio-capture' : 'local-error' });
    });
  }

  async open() {
    const context = this.context = new AudioContext();
    await context.resume();
    if (this.closed) return;
    const [model] = await Promise.all([load(), context.audioWorklet.addModule('/drive-audio.js')]);
    if (this.closed) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }
    });
    if (this.closed) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    this.stream = stream;
    stream.getAudioTracks()[0].onended = () => this.onerror({ error: 'audio-capture' });
    const recognizer = this.recognizer = new model.KaldiRecognizer(context.sampleRate);
    const emit = (transcript, isFinal) => {
      if (!transcript || this.closed) return;
      const result = [{ transcript }];
      result.isFinal = isFinal;
      this.onresult({ resultIndex: 0, results: [result] });
    };
    recognizer.on('partialresult', event => emit(event.result.partial, false));
    recognizer.on('result', event => emit(event.result.text, true));
    recognizer.on('error', () => this.onerror({ error: 'local-error' }));
    const source = context.createMediaStreamSource(stream);
    const processor = this.processor = new AudioWorkletNode(context, 'drive-audio');
    processor.port.onmessage = event => {
      if (!this.closed) recognizer.acceptWaveformFloat(event.data, context.sampleRate);
    };
    source.connect(processor);
    processor.connect(context.destination);
    this.onstart();
  }

  abort() {
    if (this.closed) return;
    this.closed = true;
    this.stream?.getTracks().forEach(track => track.stop());
    this.processor?.disconnect();
    this.processor?.port.close();
    this.context?.close().catch(() => {});
    this.recognizer?.remove();
    if (--users === 0) release = setTimeout(() => {
      const previous = loading;
      loading = null;
      previous?.then(model => model.terminate()).catch(() => {});
    }, 60000);
  }
}
