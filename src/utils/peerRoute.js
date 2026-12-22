export function peerRoute(stats) {
  const reports = [...stats.values()];
  const transport = reports.find(s => s.type === 'transport' && s.selectedCandidatePairId);
  const pair = transport ? stats.get(transport.selectedCandidatePairId)
    : reports.find(s => s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded');
  if (!pair) return '';
  const types = [pair.localCandidateId, pair.remoteCandidateId].map(id => stats.get(id)?.candidateType);
  if (types.includes('relay')) return 'TURN relay';
  return types.every(type => ['host', 'srflx', 'prflx'].includes(type)) ? 'Direct connection' : '';
}
