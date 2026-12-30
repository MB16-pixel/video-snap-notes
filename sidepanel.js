let notes = [];

const notesContainer = document.getElementById("notesContainer");
const statusMsg = document.getElementById("statusMsg");
const snapBtn = document.getElementById("snapBtn");
const exportPngBtn = document.getElementById("exportPngBtn");
const exportPdfBtn = document.getElementById("exportPdfBtn");
const clearBtn = document.getElementById("clearBtn");

// Load saved notes on startup
chrome.storage.local.get(["videoNotes"], (res) => {
  if (Array.isArray(res.videoNotes)) {
    notes = res.videoNotes;
    renderNotes();
  }
});

function saveNotes() {
  chrome.storage.local.set({ videoNotes: notes });
}

function showStatus(msg, isError = true) {
  statusMsg.style.color = isError ? "#dc2626" : "#059669";
  statusMsg.textContent = msg;
  setTimeout(() => {
    statusMsg.textContent = "";
  }, 3500);
}

// Trigger capture via button
snapBtn.addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    chrome.tabs.sendMessage(tab.id, { action: "CAPTURE_FRAME" }).catch(() => {
      showStatus("Refresh the video tab and try again.");
    });
  }
});

// Listen for incoming snapshots from content.js
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === "NEW_SNAP") {
    notes.push(msg.payload); // Appends in exact chronological order added
    saveNotes();
    renderNotes();
    showStatus("Snapshot captured!", false);
    // Scroll to the newest clipping
    setTimeout(() => {
      window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
    }, 100);
  } else if (msg.action === "CAPTURE_ERROR") {
    showStatus(msg.error);
  }
});

function renderNotes() {
  if (notes.length === 0) {
    notesContainer.innerHTML = `
      <div class="empty-state">
        Press <strong>Snap Video</strong> or <strong>Alt + S</strong> while watching a video to capture a frame and add notes.
      </div>`;
    return;
  }

  notesContainer.innerHTML = "";
  notes.forEach((item, index) => {
    const card = document.createElement("div");
    card.className = "note-card";

    card.innerHTML = `
      <div class="card-header">
        <span><strong>#${index + 1}</strong> &bull; <span class="timestamp-badge">${item.timestamp}</span></span>
        <button class="delete-item" data-index="${index}" title="Delete clipping">✕</button>
      </div>
      <img src="${item.image}" class="snap-img" alt="Snapshot ${index + 1}" />
      <textarea class="note-input" data-index="${index}" placeholder="Write your notes for this clipping...">${item.note}</textarea>
      <div class="print-note-text">${escapeHtml(item.note || "(No notes added)")}</div>
    `;

    notesContainer.appendChild(card);
  });

  // Bind note typing events
  document.querySelectorAll(".note-input").forEach((textarea) => {
    textarea.addEventListener("input", (e) => {
      const idx = Number(e.target.dataset.index);
      notes[idx].note = e.target.value;
      // Keep hidden print div in sync
      e.target.nextElementSibling.textContent =
        e.target.value || "(No notes added)";
      saveNotes();
    });
  });

  // Bind delete buttons
  document.querySelectorAll(".delete-item").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const idx = Number(e.target.dataset.index);
      notes.splice(idx, 1);
      saveNotes();
      renderNotes();
    });
  });
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

// Clear all notes
clearBtn.addEventListener("click", () => {
  if (notes.length === 0) return;
  if (confirm("Delete all captured clippings and notes?")) {
    notes = [];
    saveNotes();
    renderNotes();
  }
});

// Export PDF using clean print stylesheet
exportPdfBtn.addEventListener("click", () => {
  if (notes.length === 0) {
    showStatus("Add at least one snapshot before exporting.");
    return;
  }
  chrome.tabs.create({ url: chrome.runtime.getURL("export.html") });
});

// Export stitched PNG in exact chronological order
exportPngBtn.addEventListener("click", async () => {
  if (notes.length === 0) {
    showStatus("Add at least one snapshot before exporting.");
    return;
  }

  showStatus("Generating PNG...", false);

  const canvasWidth = 900;
  const padding = 30;
  const contentWidth = canvasWidth - padding * 2;
  const lineHeight = 24;

  // Helper to load base64 images
  const loadImage = (src) =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.src = src;
    });

  // Measure text wrapping
  const tempCanvas = document.createElement("canvas");
  const tempCtx = tempCanvas.getContext("2d");
  tempCtx.font = "16px sans-serif";

  function wrapText(text, maxWidth) {
    if (!text.trim()) return ["(No notes added)"];
    const paragraphs = text.split("\n");
    const lines = [];
    paragraphs.forEach((p) => {
      const words = p.split(" ");
      let currentLine = "";
      words.forEach((word) => {
        const testLine = currentLine ? `${currentLine} ${word}` : word;
        if (tempCtx.measureText(testLine).width > maxWidth && currentLine) {
          lines.push(currentLine);
          currentLine = word;
        } else {
          currentLine = testLine;
        }
      });
      lines.push(currentLine);
    });
    return lines;
  }

  // Pre-calculate total canvas height
  const renderedItems = [];
  let totalHeight = padding;

  for (let i = 0; i < notes.length; i++) {
    const item = notes[i];
    const img = await loadImage(item.image);
    const aspectRatio = img.height / img.width;
    const drawHeight = contentWidth * aspectRatio;
    const wrappedLines = wrapText(item.note, contentWidth);
    const textBlockHeight = wrappedLines.length * lineHeight;

    const itemHeight = 30 + drawHeight + 16 + textBlockHeight + 30;
    renderedItems.push({ item, img, drawHeight, wrappedLines, itemHeight });
    totalHeight += itemHeight;
  }

  // Draw final stitched image
  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = canvasWidth;
  exportCanvas.height = totalHeight;
  const ctx = exportCanvas.getContext("2d");

  // White background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

  let currentY = padding;

  renderedItems.forEach(({ item, img, drawHeight, wrappedLines }, idx) => {
    // Header (#1 • Timestamp)
    ctx.fillStyle = "#1d4ed8";
    ctx.font = "bold 16px sans-serif";
    ctx.fillText(
      `#${idx + 1}  •  Timestamp: ${item.timestamp}`,
      padding,
      currentY + 18,
    );
    currentY += 30;

    // Video frame image
    ctx.drawImage(img, padding, currentY, contentWidth, drawHeight);
    ctx.strokeStyle = "#e5e7eb";
    ctx.strokeRect(padding, currentY, contentWidth, drawHeight);
    currentY += drawHeight + 20;

    // Notes text
    ctx.fillStyle = "#1f2937";
    ctx.font = "16px sans-serif";
    wrappedLines.forEach((line) => {
      ctx.fillText(line, padding, currentY);
      currentY += lineHeight;
    });

    // Divider line
    currentY += 12;
    ctx.beginPath();
    ctx.moveTo(padding, currentY);
    ctx.lineTo(canvasWidth - padding, currentY);
    ctx.strokeStyle = "#d1d5db";
    ctx.stroke();
    currentY += 20;
  });

  // Trigger download
  const link = document.createElement("a");
  link.download = `video-notes-${Date.now()}.png`;
  link.href = exportCanvas.toDataURL("image/png");
  link.click();
  showStatus("PNG exported!", false);
});
