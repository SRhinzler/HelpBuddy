import React, { useEffect, useRef, useState } from 'react';
import { ChatIcon, SendIcon } from './Icons';

function formatTime(date) {
  const value = date instanceof Date ? date : new Date(date);
  return value.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function ChatPanel({ messages, self, onSend, disabled, disabledText, className = '' }) {
  const [text, setText] = useState('');
  const listRef = useRef(null);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages]);

  const submit = (event) => {
    event.preventDefault();
    const value = text.trim();
    if (!value || disabled) return;
    if (onSend(value) !== false) setText('');
  };

  return (
    <section className={`panel chat-panel ${className}`}>
      <div className="panel-heading">
        <span className="panel-icon"><ChatIcon width={18} height={18} /></span>
        <div>
          <h2>Chat</h2>
          <p>Messages stay inside this session.</p>
        </div>
      </div>

      <div className="chat-list" ref={listRef} aria-live="polite">
        {messages.length === 0 && (
          <div className="chat-empty">
            <ChatIcon width={26} height={26} />
            <p>No messages yet.</p>
            <span>Use chat to share a code, explain a step, or say hello.</span>
          </div>
        )}
        {messages.map((message) => {
          if (message.from === 'system') {
            return (
              <div className="chat-system" key={message.id}>
                {message.text}
              </div>
            );
          }
          const mine = message.from === self;
          return (
            <div className={`chat-row ${mine ? 'mine' : 'theirs'}`} key={message.id}>
              <div className="chat-bubble">
                <span className="chat-meta">
                  {mine ? 'You' : self === 'host' ? 'Helper' : 'Host'} · {formatTime(message.at)}
                </span>
                {message.text}
              </div>
            </div>
          );
        })}
      </div>

      <form className="chat-form" onSubmit={submit}>
        <input
          type="text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={disabled ? disabledText || 'Chat opens when connected' : 'Write a message…'}
          aria-label="Chat message"
          maxLength={4000}
          disabled={disabled}
          autoComplete="off"
        />
        <button
          type="submit"
          className="icon-button send-button"
          aria-label="Send message"
          disabled={disabled || !text.trim()}
        >
          <SendIcon width={18} height={18} />
        </button>
      </form>
    </section>
  );
}
