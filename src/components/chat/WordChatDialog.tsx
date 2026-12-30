"use client";

import { memo, useId, useLayoutEffect, useRef } from "react";
import Markdown from "react-markdown";
import { ArrowUp, History, MessagesSquare, X } from "lucide-react";
import {
  MAX_QUESTION_LENGTH,
  type WordChatContext,
} from "@/app/utils/wordChat";
import { useI18n } from "@/i18n/client";
import { useWordChat } from "./useWordChat";
import styles from "./WordChatDialog.module.css";

const Reply = memo(function Reply({ text }: { text: string }) {
  return (
    <div className={styles.reply} dir="auto">
      <Markdown skipHtml disallowedElements={["img", "a"]} unwrapDisallowed>
        {text}
      </Markdown>
    </div>
  );
});

export default function WordChatDialog({
  context,
  onClose,
}: {
  context: WordChatContext;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const { draft, setDraft, messages, partial, busy, error, submit, retry } =
    useWordChat(context);
  const empty = !messages.length && !busy && !error;
  const etymology = context.mode === "etymology";
  const Icon = etymology ? History : MessagesSquare;

  useLayoutEffect(() => {
    const element = dialog.current!;
    const viewport = window.visualViewport;
    const root = document.documentElement.style;
    const { overflow, scrollbarGutter } = root;
    root.overflow = "hidden";
    // The page normally reserves room for a scrollbar even when it's hidden.
    root.scrollbarGutter = "auto";
    element.showModal();
    if (!etymology) {
      input.current?.focus({ preventScroll: true });
      input.current?.setSelectionRange(
        context.word.length,
        context.word.length,
      );
    }

    // On mobile the keyboard can shrink just the visual viewport.
    function fitViewport() {
      if (!viewport) return;
      element.style.top = `${viewport.offsetTop}px`;
      element.style.height = `${viewport.height}px`;
    }
    fitViewport();
    viewport?.addEventListener("resize", fitViewport);
    viewport?.addEventListener("scroll", fitViewport);
    return () => {
      viewport?.removeEventListener("resize", fitViewport);
      viewport?.removeEventListener("scroll", fitViewport);
      root.overflow = overflow;
      root.scrollbarGutter = scrollbarGutter;
      element.close();
    };
  }, [context.word, etymology]);

  useLayoutEffect(() => {
    if (etymology && messages.length === 1 && messages[0].role === "assistant")
      input.current?.focus({ preventScroll: true });
  }, [etymology, messages]);

  useLayoutEffect(() => {
    const log = transcript.current;
    if (log && follow.current) log.scrollTop = log.scrollHeight;
  }, [messages, partial, error]);

  return (
    <dialog
      className={styles.dialog}
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header className={styles.header}>
        <Icon size={20} aria-hidden="true" />
        <h1 id={titleId}>
          {t(etymology ? "wordChat.etymology" : "wordChat.ask")}
          {!empty && <bdi>{context.word}</bdi>}
        </h1>
        <button
          type="button"
          aria-label={t("wordChat.close")}
          onClick={onClose}
        >
          <X size={22} aria-hidden="true" />
        </button>
      </header>
      <div
        className={styles.transcript}
        ref={transcript}
        onScroll={(event) => {
          const log = event.currentTarget;
          follow.current =
            log.scrollHeight - log.clientHeight - log.scrollTop < 48;
        }}
      >
        {empty && (
          <div className={styles.term}>
            <strong dir="auto">{context.word}</strong>
            <p dir="auto">{context.translation}</p>
          </div>
        )}
        <div
          className={styles.messages}
          role="log"
          aria-busy={busy}
          aria-labelledby={titleId}
        >
          {messages.map((message, index) =>
            message.role === "user" ? (
              <p className={styles.question} key={index} dir="auto">
                {message.content}
              </p>
            ) : (
              <Reply key={index} text={message.content} />
            ),
          )}
          {partial && <Reply text={partial} />}
          {busy && !partial && (
            <p className={styles.waiting} role="status">
              {t("wordChat.answering")}
            </p>
          )}
        </div>
        {error && (
          <div className={styles.error} role="alert">
            {t(error.key, error.values)}
            <button type="button" onClick={retry}>
              {t("reviewSession.retry")}
            </button>
          </div>
        )}
      </div>
      <form
        className={styles.composer}
        onSubmit={(event) => {
          event.preventDefault();
          follow.current = true;
          submit();
          input.current?.focus({ preventScroll: true });
        }}
      >
        <textarea
          ref={input}
          dir="auto"
          rows={1}
          aria-label={t("wordChat.message")}
          placeholder={t("wordChat.message")}
          value={draft}
          maxLength={MAX_QUESTION_LENGTH}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              if (!busy) event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <button
          type="submit"
          disabled={busy || !draft.trim()}
          aria-label={t("wordChat.send")}
        >
          <ArrowUp size={22} aria-hidden="true" />
        </button>
      </form>
    </dialog>
  );
}
