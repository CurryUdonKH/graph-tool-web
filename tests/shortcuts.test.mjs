import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KEYS, withKey, shortcutListHTML } from "../js/diagram/shortcuts.mjs";

const loneCmd = s => s.replace(/Ctrl\/⌘/g, "").replace(/Mac は ⌘/g, "").includes("⌘");

test("ショートカットの表記は Ctrl/⌘+キー にそろっている", () => {
  for (const [name, key] of Object.entries(KEYS)) {
    assert.ok(!loneCmd(key), name);
    if (key.includes("⌘")) assert.match(key, /^Ctrl\/⌘\+/, name);
  }
  assert.equal(withKey("複製", KEYS.duplicate), "複製 (Ctrl/⌘+D)");
});

test("作図画面とショートカット一覧に、単独の ⌘ 表記が残っていない", () => {
  const html = readFileSync(new URL("../diagram.html", import.meta.url), "utf8");
  assert.ok(!loneCmd(html));
  const editor = readFileSync(new URL("../js/diagram/editor.js", import.meta.url), "utf8")
    .split("\n").filter(line => !line.trim().startsWith("//") && !/\/\/.*⌘/.test(line)).join("\n");
  assert.ok(!loneCmd(editor));
  const list = shortcutListHTML([["V", "選択"]]);
  assert.ok(!loneCmd(list));
  for (const key of ["undo", "duplicate", "paste", "front", "back"]) assert.ok(list.includes(KEYS[key]), key);
});

test("ボタンのツールチップは一覧と同じ表記", () => {
  const html = readFileSync(new URL("../diagram.html", import.meta.url), "utf8");
  for (const [label, key] of [["元に戻す", KEYS.undo], ["やり直す", KEYS.redo], ["複製", KEYS.duplicate], ["削除", KEYS.del]])
    assert.ok(html.includes(`title="${withKey(label, key)}"`), label);
});
