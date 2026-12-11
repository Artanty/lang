// injected as a <style> tag at mount: the ext host imports only the
// remote's JS entry, so a separate .css output file would never load.
// Fully self-contained dark surface — the ext shell is dark, the local
// preview page is light; nothing is inherited from either host.
export const CSS = `.lang-app {
  display: flex;
  flex-direction: column;
  gap: 8px;
  height: 100%;
  box-sizing: border-box;
  padding: 10px;
  border-radius: 12px;
  background: #1c1c1e;
  font: 14px/1.4 system-ui, sans-serif;
  color: #e8e8e8;
}
.lang-app * {
  box-sizing: border-box;
}
.lang-app .bar {
  display: flex;
  gap: 6px;
  align-items: center;
}
.lang-app select {
  flex: 1;
  min-width: 0;
  padding: 6px;
  border: 1px solid #3a3a3c;
  border-radius: 8px;
  background: #2c2c2e;
  color: #e8e8e8;
}
.lang-app button {
  border: 1px solid #3a3a3c;
  border-radius: 8px;
  background: #2c2c2e;
  color: #e8e8e8;
  padding: 6px 10px;
  cursor: pointer;
}
.lang-app button:hover {
  border-color: #5a5a5e;
}
.lang-app .go {
  background: #1a73e8;
  color: #fff;
  border-color: #1a73e8;
}
.lang-app textarea {
  min-height: 90px;
  resize: vertical;
  padding: 10px;
  border: 1px solid #3a3a3c;
  border-radius: 8px;
  background: #232325;
  color: #e8e8e8;
  font: inherit;
}
.lang-app textarea::placeholder {
  color: #8e8e93;
}
.lang-app .error {
  color: #ff6961;
  padding: 6px 10px;
  border: 1px solid #ff696144;
  border-radius: 8px;
  background: #3a1d1b;
}
.lang-app .result {
  border: 1px solid #3a3a3c;
  border-radius: 8px;
  padding: 10px;
  background: #232325;
}
.lang-app .meta {
  font-size: 12px;
  color: #98989d;
}
.lang-app .text {
  margin-top: 4px;
  white-space: pre-wrap;
}
.lang-app .alts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.lang-app .alt {
  font-size: 12px;
  border-radius: 999px;
  padding: 3px 10px;
  background: #2c2c2e;
}
.lang-app .lists {
  overflow: auto;
  flex: 1;
  min-height: 60px;
}
.lang-app .tabs {
  display: flex;
  gap: 6px;
  margin-bottom: 6px;
}
.lang-app .tabs .on {
  background: #264f78;
  border-color: #1a73e8;
  color: #fff;
}
.lang-app .row-main {
  display: flex;
  gap: 6px;
  align-items: flex-start;
  padding: 6px 0;
  border-bottom: 1px solid #3a3a3c;
}
.lang-app .row-texts {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.lang-app .row-texts span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #e8e8e8;
}
.lang-app .row-trans {
  color: #a9a9ae;
  font-size: 13px;
}
.lang-app .row-alts {
  display: flex;
  flex-wrap: nowrap;
  gap: 4px;
  overflow: hidden;
  margin-top: 2px;
}
.lang-app .row-alts em {
  font-style: normal;
  font-size: 11px;
  color: #8ab4f8;
  white-space: nowrap;
}
.lang-app .star,
.lang-app .edit,
.lang-app .del {
  border: none;
  background: none;
  padding: 2px;
  color: #98989d;
}
.lang-app .star:hover,
.lang-app .edit:hover,
.lang-app .del:hover {
  color: #fff;
}
.lang-app .row-texts {
  cursor: pointer;
}
.lang-app .row-edit {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 6px 0;
  border-bottom: 1px solid #3a3a3c;
}
.lang-app .row-edit textarea {
  min-height: 44px;
}
.lang-app .row-edit-actions {
  display: flex;
  gap: 6px;
}
`;
