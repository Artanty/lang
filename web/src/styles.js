// injected as a <style> tag at mount: the ext host imports only the
// remote's JS entry, so a separate .css output file would never load
export const CSS = `.lang-app {
  display: flex;
  flex-direction: column;
  gap: 8px;
  height: 100%;
  font: 14px/1.4 system-ui, sans-serif;
  color: #1a1a1a;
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
  border: 1px solid #ddd;
  border-radius: 8px;
  background: #fff;
}
.lang-app button {
  border: 1px solid #ddd;
  border-radius: 8px;
  background: #fff;
  padding: 6px 10px;
  cursor: pointer;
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
  border: 1px solid #ddd;
  border-radius: 8px;
  font: inherit;
}
.lang-app .error {
  color: #c5221f;
  padding: 6px 10px;
  border: 1px solid #c5221f33;
  border-radius: 8px;
  background: #fce8e6;
}
.lang-app .result {
  border: 1px solid #ddd;
  border-radius: 8px;
  padding: 10px;
}
.lang-app .meta {
  font-size: 12px;
  color: #777;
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
  background: #e8f0fe;
  border-color: #1a73e8;
}
.lang-app .row-main {
  display: flex;
  gap: 6px;
  align-items: flex-start;
  padding: 6px 0;
  border-bottom: 1px solid #eee;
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
}
.lang-app .row-trans {
  color: #555;
  font-size: 13px;
}
.lang-app .star,
.lang-app .del {
  border: none;
  background: none;
  padding: 2px;
  color: #999;
}
`;
