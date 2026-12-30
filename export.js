chrome.storage.local.get(["videoNotes"], async (res) => {
  const notes = Array.isArray(res.videoNotes) ? res.videoNotes : [];
  const out = document.getElementById("out");

  if (notes.length === 0) {
    out.textContent = "No snapshots found.";
    return;
  }

  notes.forEach((item, idx) => {
    const card = document.createElement("div");
    card.className = "card";

    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = `#${idx + 1} • Timestamp: ${item.timestamp}`;

    const img = document.createElement("img");
    img.src = item.image;
    img.alt = `Snapshot ${idx + 1}`;

    const note = document.createElement("div");
    note.className = "note";
    note.textContent = item.note || "(No notes added)";

    card.append(meta, img, note);
    out.appendChild(card);
  });

  // Wait for all base64/data images to decode before opening print dialog
  await Promise.all(
    Array.from(document.images).map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise((r) => (img.onload = img.onerror = r)),
    ),
  );

  window.print();
});
