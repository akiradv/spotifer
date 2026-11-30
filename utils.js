function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total % 3600 / 60);
  const remainder = String(total % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${remainder}` : `${minutes}:${remainder}`;
}

function classifyAlbum(count) {
  if (count === 1) return 'Single';
  if (count <= 6) return 'EP';
  return 'Álbum';
}

function sumDurations(tracks) {
  return tracks.reduce((sum, track) => sum + (track.duration || 0), 0);
}

function slugifyName(name) {
  return (name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '') || 'album';
}

function buildExportData(album, tracks) {
  return {
    album: {
      name: (album.name || '').trim() || 'Meu Álbum',
      cover: album.cover || '',
      type: classifyAlbum(album.tracks.length),
      duration: sumDurations(album.tracks),
      trackCount: album.tracks.length
    },
    tracks: tracks.map(track => ({ name: track.name, duration: formatDuration(track.duration) }))
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { formatDuration, classifyAlbum, sumDurations, slugifyName, buildExportData };
}