import React, { useEffect, useRef, useState } from 'react';
import YouTube from 'react-youtube';
import { v4 as uuidv4 } from 'uuid';

// Dummy Zuschauer-Liste (später per WS ersetzen)
const dummyViewers = ['Anna', 'Max', 'Julia', 'Tom'];

const WS_URL = 'ws://localhost:3001';

// Funktion um Video-ID aus URL zu extrahieren (robust)
function extractVideoId(url) {
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]{11}).*/;
  const match = url.match(regExp);
  return match ? match[2] : null;
}

// Video-Titel via YouTube Data API ist möglich, hier Dummy-Titel für IDs:
const videoTitles = {
  'dQw4w9WgXcQ': 'Rick Astley - Never Gonna Give You Up',
  'M7lc1UVf-VE': 'YouTube Developers Live',
};

function App() {
  const [roomId, setRoomId] = useState('');
  const [connected, setConnected] = useState(false);
  const [playlist, setPlaylist] = useState([]);
  const [currentVideo, setCurrentVideo] = useState({ id: null, time: 0, paused: true });
  const [videoUrl, setVideoUrl] = useState('');
  const [volume, setVolume] = useState(0.8);
  const [viewers, setViewers] = useState(dummyViewers);

  const ws = useRef(null);
  const playerRef = useRef(null);
  const seekingRef = useRef(false);

  useEffect(() => {
    if (!roomId) return;

    ws.current = new WebSocket(WS_URL);

    ws.current.onopen = () => {
      ws.current.send(JSON.stringify({ type: 'JOIN_ROOM', payload: { roomId } }));
      setConnected(true);
    };

    ws.current.onmessage = (event) => {
      const data = JSON.parse(event.data);
      switch (data.type) {
        case 'INIT_STATE':
          setPlaylist(data.payload.playlist);
          setCurrentVideo(data.payload.currentVideo);
          setViewers(data.payload.viewers || dummyViewers);
          break;
        case 'SYNC_ACTION':
          setCurrentVideo(data.payload);
          break;
        case 'UPDATE_PLAYLIST':
          setPlaylist(data.payload.playlist);
          break;
        case 'VIEWERS_UPDATE':
          setViewers(data.payload.viewers);
          break;
        default:
          break;
      }
    };

    ws.current.onclose = () => {
      setConnected(false);
      setViewers([]);
    };

    return () => {
      ws.current.close();
    };
  }, [roomId]);

  // YouTube Player Events
  const onPlayerReady = (event) => {
    playerRef.current = event.target;
    playerRef.current.setVolume(volume * 100);
    // Sync Video-Status
    const { id, time, paused } = currentVideo;
    if (id) {
      if (paused) playerRef.current.pauseVideo();
      else playerRef.current.playVideo();
      playerRef.current.seekTo(time, true);
    }
  };

  // Lautstärke synchronisieren
  useEffect(() => {
    if (playerRef.current) {
      playerRef.current.setVolume(volume * 100);
    }
  }, [volume]);

  // Sync Video Status zum Player
  useEffect(() => {
    if (!playerRef.current || !currentVideo.id) return;
    const player = playerRef.current;
    if (player.getVideoData().video_id !== currentVideo.id) {
      player.loadVideoById(currentVideo.id, currentVideo.time);
    } else {
      if (!seekingRef.current) {
        player.seekTo(currentVideo.time, true);
      }
      if (currentVideo.paused) player.pauseVideo();
      else player.playVideo();
    }
  }, [currentVideo]);

  // Sync Aktion an Server senden
  const sendSync = (payload) => {
    if (ws.current && ws.current.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify({ type: 'SYNC_ACTION', payload }));
    }
  };

  // Player Events
  const onPlay = () => {
    if (seekingRef.current) return;
    const time = playerRef.current.getCurrentTime();
    sendSync({ id: currentVideo.id, time, paused: false });
  };

  const onPause = () => {
    if (seekingRef.current) return;
    const time = playerRef.current.getCurrentTime();
    sendSync({ id: currentVideo.id, time, paused: true });
  };

  const onSeek = (event) => {
    seekingRef.current = true;
    const time = event.target.getCurrentTime();
    sendSync({ id: currentVideo.id, time, paused: false });
    setTimeout(() => { seekingRef.current = false; }, 500);
  };

  // Video zur Playlist hinzufügen
  const addVideoToPlaylist = () => {
    const videoId = extractVideoId(videoUrl);
    if (!videoId) {
      alert('Bitte gültige YouTube-URL eingeben!');
      return;
    }
    if (playlist.find(v => v === videoId)) {
      alert('Video ist bereits in der Playlist!');
      return;
    }
    const newPlaylist = [...playlist, videoId];
    setPlaylist(newPlaylist);
    ws.current.send(JSON.stringify({ type: 'UPDATE_PLAYLIST', payload: { playlist: newPlaylist } }));
    setVideoUrl('');
    if (!currentVideo.id) {
      sendSync({ id: videoId, time: 0, paused: false });
    }
  };

  // Raum beitreten
  const joinRoom = () => {
    if (!roomId.trim()) {
      alert('Bitte Raum-ID eingeben!');
      return;
    }
    setRoomId(roomId.trim());
  };

  // Hilfsfunktion: Titel anzeigen
  const getVideoTitle = (id) => {
    return videoTitles[id] || `Video: ${id}`;
  };

  return (
    <div style={styles.container}>
      {!connected && (
        <>
          <h2 style={styles.title}>🎬 Watch Together Clone</h2>
          <input
            type="text"
            placeholder="Raum-ID eingeben oder neu erstellen"
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
            style={styles.input}
          />
          <button onClick={joinRoom} style={styles.button}>Beitreten</button>
        </>
      )}

      {connected && (
        <>
          <h3 style={styles.room}>Raum: {roomId}</h3>

          <YouTube
            videoId={currentVideo.id}
            onReady={onPlayerReady}
            onPlay={onPlay}
            onPause={onPause}
            onStateChange={(e) => {
              if (e.data === 1) onPlay();
              else if (e.data === 2) onPause();
              else if (e.data === 3) onSeek(e);
            }}
            opts={{
              playerVars: {
                controls: 1,
                modestbranding: 1,
                rel: 0,
                enablejsapi: 1,
                iv_load_policy: 3,
                fs: 0,
                disablekb: 1,
                autoplay: 0,
              },
            }}
            style={{ borderRadius: 10 }}
          />

          <div style={{ marginTop: 20, display: 'flex', gap: 20, flexWrap: 'wrap' }}>
            <div style={styles.playlistContainer}>
              <h4>Playlist</h4>
              {playlist.length === 0 && <p>Keine Videos in der Playlist</p>}
              <ul style={styles.playlist}>
                {playlist.map((videoId, i) => (
                  <li
                    key={i}
                    style={{
                      fontWeight: videoId === currentVideo.id ? 'bold' : 'normal',
                      cursor: 'pointer',
                      marginBottom: 6,
                    }}
                    onClick={() => sendSync({ id: videoId, time: 0, paused: false })}
                  >
                    {getVideoTitle(videoId)}
                  </li>
                ))}
              </ul>
            </div>

            <div style={styles.viewersContainer}>
              <h4>Aktuelle Zuschauer</h4>
              {viewers.length === 0 && <p>Keine Zuschauer</p>}
              <ul>
                {viewers.map((v, i) => (
                  <li key={i}>{v}</li>
                ))}
              </ul>
            </div>
          </div>

          <div style={{ marginTop: 20, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              type="text"
              placeholder="YouTube Video-URL eingeben"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              style={{ ...styles.input, flexGrow: 1, minWidth: 240 }}
            />
            <button onClick={addVideoToPlaylist} style={styles.button}>Zur Playlist hinzufügen</button>
          </div>

          <div style={{ marginTop: 20 }}>
            <label style={{ color: '#eee', fontWeight: 'bold' }}>
              Lautstärke:&nbsp;
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={volume}
                onChange={(e) => setVolume(parseFloat(e.target.value))}
              />
              &nbsp;{Math.round(volume * 100)}%
            </label>
          </div>
        </>
      )}
    </div>
  );
}

const styles = {
  container: {
    backgroundColor: '#121212',
    color: '#eee',
    minHeight: '100vh',
    padding: 24,
    fontFamily: "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif",
  },
  title: {
    marginBottom: 16,
    textAlign: 'center',
  },
  input: {
    padding: '10px 14px',
    fontSize: 16,
    borderRadius: 6,
    border: 'none',
    outline: 'none',
    flexGrow: 1,
  },
  button: {
    backgroundColor: '#007bff',
    color: 'white',
    border: 'none',
    borderRadius: 6,
    padding: '10px 18px',
    cursor: 'pointer',
    fontWeight: 'bold',
    fontSize: 16,
  },
  room: {
    marginBottom: 12,
  },
  playlistContainer: {
    flex: 1,
    minWidth: 280,
    backgroundColor: '#222',
    borderRadius: 8,
    padding: 12,
  },
  playlist: {
    listStyle: 'none',
    paddingLeft: 0,
    marginTop: 8,
  },
  viewersContainer: {
    minWidth: 180,
    backgroundColor: '#222',
    borderRadius: 8,
    padding: 12,
  },
};

export default App;
