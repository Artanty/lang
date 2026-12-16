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
.lang-app .input-wrap {
  position: relative;
}
.lang-app .input-wrap textarea {
  width: 100%;
  padding-right: 34px;
}
.lang-app .clear {
  position: absolute;
  top: 6px;
  right: 6px;
  padding: 2px 6px;
  border: none;
  background: #2c2c2ecc;
  border-radius: 6px;
  color: #98989d;
  font-size: 12px;
  line-height: 16px;
}
.lang-app .clear:hover {
  color: #fff;
  background: #3a3a3c;
}
.lang-app textarea::placeholder {
  color: #8e8e93;
}
.lang-app input:not([type="checkbox"]) {
  flex: 1;
  min-width: 0;
  padding: 6px;
  border: 1px solid #3a3a3c;
  border-radius: 8px;
  background: #232325;
  color: #e8e8e8;
  font: inherit;
}
.lang-app input::placeholder {
  color: #8e8e93;
}
.lang-app button:disabled {
  opacity: 0.55;
  cursor: wait;
}
.lang-app .spinner {
  display: inline-block;
  width: 12px;
  height: 12px;
  margin-right: 6px;
  border: 2px solid #ffffff66;
  border-top-color: #fff;
  border-radius: 50%;
  vertical-align: -2px;
  animation: lang-spin 0.7s linear infinite;
}
@keyframes lang-spin {
  to {
    transform: rotate(360deg);
  }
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
.lang-app .result.loading {
  display: flex;
  gap: 8px;
  align-items: center;
  min-height: 44px;
  color: #98989d;
}
.lang-app .loading .spinner {
  margin-right: 0;
  border-color: #5a5a5e;
  border-top-color: #e8e8e8;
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
.lang-app .images {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  margin-top: 8px;
}
.lang-app .row-edit .images,
.lang-app .lists > .images {
  margin-top: 0;
  margin-bottom: 6px;
}
.lang-app .thumb {
  position: relative;
  flex: none;
  width: 56px;
  height: 40px;
  border-radius: 6px;
  overflow: hidden;
  background: #2c2c2e;
}
.lang-app .thumb img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.lang-app .thumb-del {
  position: absolute;
  top: 0;
  right: 0;
  padding: 0 5px;
  border: none;
  border-radius: 0 0 0 6px;
  background: #000000b3;
  color: #fff;
  font-size: 11px;
  line-height: 16px;
}
.lang-app .paste {
  flex: 1 1 200px;
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  padding: 6px 10px;
  border: 1px dashed #5a5a5e;
  border-radius: 8px;
  color: #98989d;
  font-size: 12px;
  cursor: pointer;
  outline: none;
}
.lang-app .paste:focus {
  border-color: #1a73e8;
  border-style: solid;
  color: #e8e8e8;
  background: #1a73e81a;
}
.lang-app .paste .spinner {
  margin-right: 0;
  border-color: #5a5a5e;
  border-top-color: #e8e8e8;
}
.lang-app .paste-note {
  flex-basis: 100%;
  color: #ff6961;
  font-size: 12px;
}
.lang-app .lists {
  overflow: auto;
  flex: 1;
  min-height: 60px;
}
.lang-app .lists::-webkit-scrollbar {
  width: 10px;
}
.lang-app .lists::-webkit-scrollbar-track {
  background: transparent;
}
.lang-app .lists::-webkit-scrollbar-thumb {
  background: #3a3a3c;
  border-radius: 999px;
  border: 3px solid #1c1c1e;
}
.lang-app .lists::-webkit-scrollbar-thumb:hover {
  background: #5a5a5e;
}
.lang-app .lists,
.lang-app .picker-list {
  scrollbar-width: thin;
  scrollbar-color: #3a3a3c transparent;
}
.lang-app .picker-list::-webkit-scrollbar {
  width: 8px;
}
.lang-app .picker-list::-webkit-scrollbar-thumb {
  background: #3a3a3c;
  border-radius: 999px;
  border: 2px solid #232325;
}
.lang-app .picker-list::-webkit-scrollbar-thumb:hover {
  background: #5a5a5e;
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
  padding: 6px 14px 6px 0;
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
.lang-app .row-topics em {
  color: #d0b37a;
}
.lang-app .row-thumbs {
  display: flex;
  gap: 4px;
  margin-top: 4px;
  overflow: hidden;
}
.lang-app .row-thumbs img {
  flex: none;
  width: 32px;
  height: 24px;
  border-radius: 4px;
  object-fit: cover;
  background: #2c2c2e;
}
.lang-app .picker {
  margin: 0 0 6px 22px;
  padding: 6px 8px;
  border: 1px solid #3a3a3c;
  border-radius: 8px;
  background: #232325;
}
.lang-app .picker-list {
  display: flex;
  flex-direction: column;
  max-height: 150px;
  overflow: auto;
}
.lang-app .picker label {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 3px 2px;
  color: #e8e8e8;
}
.lang-app .picker label span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.lang-app .picker input[type="checkbox"] {
  flex: none;
  margin: 0;
  accent-color: #1a73e8;
}
.lang-app .picker-new {
  display: flex;
  gap: 6px;
  margin-top: 6px;
}
.lang-app .topic-row,
.lang-app .topic-head {
  display: flex;
  gap: 6px;
  align-items: center;
  padding: 6px 14px 6px 0;
  border-bottom: 1px solid #3a3a3c;
}
.lang-app .topic-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
}
.lang-app .count {
  margin-left: 6px;
  color: #98989d;
  font-size: 12px;
}
.lang-app .topic-rename,
.lang-app .new-topic {
  display: flex;
  gap: 6px;
  flex: 1;
  min-width: 0;
}
.lang-app .new-topic {
  margin-top: 8px;
}
.lang-app .back {
  padding: 0 6px 0 2px;
  border: none;
  background: none;
  font-size: 18px;
  line-height: 1;
}
.lang-app .empty {
  padding: 10px 0;
  color: #98989d;
  font-size: 13px;
}
.lang-app .lists > .error {
  margin-bottom: 6px;
}
.lang-app .tag,
.lang-app .star,
.lang-app .edit,
.lang-app .del {
  border: none;
  background: none;
  padding: 2px;
  color: #98989d;
}
.lang-app .tag:hover,
.lang-app .star:hover,
.lang-app .edit:hover,
.lang-app .del:hover {
  color: #fff;
}
.lang-app .tag svg {
  display: block;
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
