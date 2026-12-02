/** Render the small formatting subset emitted by the chatbot, with React escaping all text. */
export function AiChatReply({ text }: { text: string }) {
  return <p className="whitespace-pre-wrap break-words rounded-2xl rounded-tl-sm border border-slate-100 bg-white p-3 text-sm leading-relaxed text-slate-800 shadow-sm">
    {text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
      part.startsWith("**") && part.endsWith("**")
        ? <strong key={index}>{part.slice(2, -2)}</strong> : part,
    )}
  </p>;
}
