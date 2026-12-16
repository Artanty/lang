// Images — paste-to-attach pictures of one owner (a word or a topic): click
// the box, then ⌘V / Ctrl+V drops the clipboard image onto it. A capture is
// downscaled and re-encoded in the browser before upload: the blobs live in
// MySQL (the deploy has no disk), so a multi-MB retina screenshot must not
// go in raw. Stored images are immutable by id, so the browser caches them.
import React from "react";
import * as api from "./api.js";

const { useState } = React;

const MAX_EDGE = 1280; // long edge of the stored copy, px
const JPEG_QUALITY = 0.85;

const PASTE_KEY = /mac/i.test(
  (navigator.userAgentData && navigator.userAgentData.platform) ||
    navigator.platform ||
    ""
)
  ? "⌘V"
  : "Ctrl+V";

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("could not read the image"));
    reader.readAsDataURL(file);
  });
}

// data URL of a <= MAX_EDGE jpeg copy; throws when the canvas path is
// unavailable (the caller falls back to the original file and the back
// validates the bytes itself)
async function toDataUrl(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("not an image"));
      image.src = url;
    });
    const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    if (!data.startsWith("data:image/jpeg")) throw new Error("could not encode");
    return data;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// `images` is the owner's list, held by the parent (the word row / the topic),
// and onChange(updater) rewrites it — so every place showing the same owner
// (list row, editor, result card) stays in step without a refetch
export default function Images({ images, owner, onChange }) {
  const [busy, setBusy] = useState(""); // "" | label shown while a request runs

  const add = async (file) => {
    setBusy("Uploading…");
    try {
      let data;
      try {
        data = await toDataUrl(file);
      } catch (e) {
        data = await readFile(file);
      }
      const image = await api.addImage(owner, data);
      onChange((prev) => [...prev, image]);
    } catch (e) {
      setBusy(String(e.message || e));
      return;
    }
    setBusy("");
  };

  const remove = async (id) => {
    setBusy("Removing…");
    try {
      await api.deleteImage(id);
      onChange((prev) => prev.filter((i) => i.id !== id));
    } catch (e) {
      setBusy(String(e.message || e));
      return;
    }
    setBusy("");
  };

  // fires on this box while it has focus — which the click gave it
  const onPaste = (e) => {
    const item = Array.from((e.clipboardData && e.clipboardData.items) || []).find(
      (i) => i.kind === "file" && i.type.startsWith("image/")
    );
    const file = item && item.getAsFile();
    if (!file) return;
    e.preventDefault();
    if (!busy) add(file);
  };

  const working = busy === "Uploading…" || busy === "Removing…";
  return (
    <div className="images">
      {images.map((i) => (
        <span key={i.id} className="thumb">
          <a href={api.imageUrl(i.id)} target="_blank" rel="noreferrer">
            <img src={api.imageUrl(i.id)} alt="" />
          </a>
          <button className="thumb-del" title="Remove image" onClick={() => remove(i.id)}>
            ✕
          </button>
        </span>
      ))}
      <div
        className="paste"
        tabIndex={0}
        role="button"
        aria-busy={working}
        onPaste={onPaste}
      >
        {working && <span className="spinner" />}
        {working ? busy : `Click, then ${PASTE_KEY} to paste an image`}
      </div>
      {busy && !working && <div className="paste-note">{busy}</div>}
    </div>
  );
}
