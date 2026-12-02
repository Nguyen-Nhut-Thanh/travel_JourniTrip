import React from "react";
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AiChatReply } from "@/components/chat/ai_chat/AiChatReply";
import { aiChatStorageKey, parseAiChatTurns } from "./ai-session";

Object.assign(globalThis, { React });
const token = (accountId: number) => `header.${Buffer.from(JSON.stringify({ accountId })).toString("base64url")}.signature`;
test("history keys separate accounts and anonymous sessions", () => {
  assert.notEqual(aiChatStorageKey(token(1)), aiChatStorageKey(token(2)));
  assert.notEqual(aiChatStorageKey(token(1)), aiChatStorageKey(null));
  assert.equal(aiChatStorageKey("invalid"), aiChatStorageKey(null));
});
test("history discards malformed entries and expired blob previews", () => {
  assert.deepEqual(parseAiChatTurns("not json"), []);
  const parsed = parseAiChatTurns(JSON.stringify([
    { message: "Tour", imagePreview: "blob:expired", response: { reply: "Xin chào", tours: [] } },
    { message: "Bad", response: { reply: "Bad", tours: [{ id: 1, title: "Bad", url: "javascript:alert(1)" }] } },
  ]));
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].imagePreview, undefined);
});
test("history remains bounded across long conversations", () => {
  const turns = Array.from({ length: 60 }, (_, i) => ({ message: String(i), response: { reply: "OK", tours: [] } }));
  const parsed = parseAiChatTurns(JSON.stringify(turns));
  assert.equal(parsed.length, 40);
  assert.equal(parsed[0].message, "20");
});
test("reply renders bold text while escaping model-provided HTML", () => {
  const html = renderToStaticMarkup(<AiChatReply text={'**Đà Lạt**\n<script>alert("x")</script>'} />);
  assert.match(html, /<strong>Đà Lạt<\/strong>/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
});
