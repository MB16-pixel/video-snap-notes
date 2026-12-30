function formatTime(seconds) {
  if (isNaN(seconds)) return "00:00";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  return [
    hrs > 0 ? String(hrs).padStart(2, "0") : null,
    String(mins).padStart(2, "0"),
    String(secs).padStart(2, "0"),
  ]
    .filter(Boolean)
    .join(":");
}

function getTargetVideo() {
  const videos = Array.from(document.querySelectorAll("video")).filter(
    (v) => v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0,
  );
  if (videos.length === 0) return null;

  // Prefer actively playing video, otherwise pick largest by area
  const playing = videos.find((v) => !v.paused);
  if (playing) return playing;

  return videos.sort(
    (a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight,
  )[0];
}

function captureVideoFrame() {
  const video = getTargetVideo();
  if (!video) {
    chrome.runtime.sendMessage({
      action: "CAPTURE_ERROR",
      error: "No active video found on this page.",
    });
    return;
  }

  try {
    const canvas = document.createElement("canvas");
    // Scale down slightly if 4K to keep memory and storage lightweight
    const maxWidth = 1280;
    const scale = video.videoWidth > maxWidth ? maxWidth / video.videoWidth : 1;
    canvas.width = video.videoWidth * scale;
    canvas.height = video.videoHeight * scale;

    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL("image/png");
    const timestamp = formatTime(video.currentTime);

    chrome.runtime.sendMessage({
      action: "NEW_SNAP",
      payload: {
        id: Date.now(),
        image: dataUrl,
        timestamp: timestamp,
        title: document.title,
        url: window.location.href,
        note: "",
      },
    });
  } catch (err) {
    // Fallback notice if a site blocks cross-origin canvas extraction (DRM/CORS)
    chrome.runtime.sendMessage({
      action: "CAPTURE_ERROR",
      error: "Unable to capture frame due to site CORS/DRM restrictions.",
    });
  }
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === "CAPTURE_FRAME") {
    captureVideoFrame();
  }
});
