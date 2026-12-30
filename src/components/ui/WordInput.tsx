"use client";
import {
  languageLabelKey,
  getLanguageCode,
  isSourceLanguage,
  SourceLanguage,
  SourceLanguages,
} from "@/components/ui/Languages";
import type { UiMessage } from "@/i18n/messages";
import {
  messageFromError,
  MessageError,
  errorFromResponse,
} from "@/i18n/errors";

import { useI18n } from "@/i18n/client";

import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import styles from "./WordInput.module.css";
import { StructuredResponseDisplay } from "@/components/ui/StructuredResponseDisplay";
import {
  TranslationResponse,
  TranslationResponseSchema,
} from "@/app/utils/translationSchema";
import { readJsonLines } from "@/app/utils/readJsonLines";
import { useLanguages } from "@/lib/languages/useLanguages";

type TranslationEntry = TranslationResponse & {
  sourceLang?: string;
  targetLang?: string;
  historyId?: string;
  createdAt?: string;
};

const HISTORY_LABEL_LIMIT = 100;
const HISTORY_QUERY_KEY = ["translationHistory"] as const;

type HistoryPage = {
  history: TranslationEntry[];
  nextCursor: string | null;
};

type HistoryApiItem = {
  id: string;
  responseJson: TranslationResponse;
  sourceLang: string;
  targetLang: string;
  createdAt: string;
};

async function fetchHistoryPage({
  pageParam,
}: {
  pageParam: string | null;
}): Promise<HistoryPage> {
  const search = pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : "";
  const response = await fetch(`/api/history/list${search}`);
  if (!response.ok) {
    throw new MessageError("errors.failedToFetchHistory");
  }

  const data = (await response.json()) as {
    history?: HistoryApiItem[];
    nextCursor?: string | null;
  };
  if (!Array.isArray(data.history)) {
    throw new MessageError("errors.invalidHistoryResponse");
  }

  return {
    history: data.history.map((item) => ({
      ...item.responseJson,
      historyId: item.id,
      sourceLang: isSourceLanguage(item.sourceLang)
        ? getLanguageCode(item.sourceLang)
        : item.sourceLang,
      targetLang: item.targetLang,
      createdAt: item.createdAt,
    })),
    nextCursor: typeof data.nextCursor === "string" ? data.nextCursor : null,
  };
}

function getHistoryLabel(entry: TranslationEntry) {
  const label = `${entry.original} - ${entry.translation}`;

  return label.length > HISTORY_LABEL_LIMIT
    ? `${label.slice(0, HISTORY_LABEL_LIMIT).trimEnd()}...`
    : label;
}

function localMidnight() {
  return new Date().setHours(0, 0, 0, 0);
}

function HistoryList({
  entries,
  disabled,
  hasNextPage,
  isFetchingNextPage,
  isFetchNextPageError,
  reachedEnd,
  onLoadMore,
  onRetry,
  onSelect,
}: {
  entries: TranslationEntry[];
  disabled: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  reachedEnd: boolean;
  onLoadMore: () => Promise<unknown>;
  onRetry: () => Promise<unknown>;
  onSelect: (entry: TranslationEntry) => void;
}) {
  "use no memo";

  const { t, locale } = useI18n();
  const listRef = useRef<HTMLUListElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const [scrollMargin, setScrollMargin] = useState(0);
  const [todayStart, setTodayStart] = useState(localMidnight);

  useEffect(() => {
    const refresh = () => setTodayStart(localMidnight());
    const tomorrow = new Date(todayStart).setHours(24, 0, 0, 0);
    const timer = window.setTimeout(refresh, tomorrow - Date.now());
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [todayStart]);

  const dayLabels = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
    const today = formatter.format(todayStart);
    // The instant before local midnight is yesterday even on a clock change.
    const yesterday = formatter.format(todayStart - 1);
    let previousDay: string | undefined;
    return entries.map(({ createdAt }) => {
      if (!createdAt) return null;
      const timestamp = Date.parse(createdAt);
      if (Number.isNaN(timestamp)) return null;
      const day = formatter.format(timestamp);
      if (day === previousDay) return null;
      previousDay = day;
      if (day === today) return t("wordInput.today");
      if (day === yesterday) return t("wordInput.yesterday");
      return day;
    });
  }, [entries, locale, t, todayStart]);

  const updateScrollMargin = useCallback(() => {
    if (!listRef.current) return;
    const nextMargin =
      listRef.current.getBoundingClientRect().top + window.scrollY;
    setScrollMargin((current) =>
      current === nextMargin ? current : nextMargin,
    );
  }, []);

  useLayoutEffect(() => {
    updateScrollMargin();
  });

  useEffect(() => {
    window.addEventListener("resize", updateScrollMargin);
    return () => window.removeEventListener("resize", updateScrollMargin);
  }, [updateScrollMargin]);

  // oxlint-disable-next-line react/incompatible-library -- "use no memo" keeps rows and height current as TanStack reuses the same virtualizer.
  const rowVirtualizer = useWindowVirtualizer<HTMLLIElement>({
    count: entries.length,
    estimateSize: (index) => (dayLabels[index] ? 70 : 38),
    getItemKey: (index) => entries[index]?.historyId ?? `history-${index}`,
    overscan: 10,
    scrollMargin,
  });

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || !hasNextPage) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !isFetchingNextPage) {
          void onLoadMore();
        }
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, onLoadMore]);

  return (
    <>
      <ul
        ref={listRef}
        className={styles.historyList}
        style={{ height: `${rowVirtualizer.getTotalSize()}px` }}
      >
        {rowVirtualizer.getVirtualItems().map((virtualRow) => {
          const entry = entries[virtualRow.index];
          const dayLabel = dayLabels[virtualRow.index];
          return (
            <li
              key={virtualRow.key}
              ref={rowVirtualizer.measureElement}
              data-index={virtualRow.index}
              className={styles.historyRow}
              style={{
                transform: `translateY(${virtualRow.start - scrollMargin}px)`,
              }}
            >
              {dayLabel && <h4 className={styles.historyDay}>{dayLabel}</h4>}
              <button
                className={styles.loadFromHistoryButton}
                disabled={disabled}
                onClick={() => onSelect(entry)}
                aria-label={t("wordInput.openTranslationValue", {
                  value0: entry.original,
                })}
                title={t("wordInput.openTranslation")}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <circle cx="10.75" cy="10.75" r="6.25" />
                  <path d="m15.4 15.4 4.1 4.1" />
                </svg>
              </button>
              <span title={`${entry.original} - ${entry.translation}`}>
                {getHistoryLabel(entry)}
              </span>
            </li>
          );
        })}
      </ul>
      <div ref={loadMoreRef} className={styles.historyStatus}>
        {isFetchingNextPage ? (
          <span role="status">{t("wordInput.loadingMoreHistory")}</span>
        ) : isFetchNextPageError ? (
          <>
            <span role="alert">{t("wordInput.couldnTLoadMoreHistory")}</span>
            <button type="button" onClick={() => void onRetry()}>
              {t("reviewSession.retry")}
            </button>
          </>
        ) : reachedEnd ? (
          <span>{t("wordInput.endOfHistory")}</span>
        ) : null}
      </div>
    </>
  );
}

const SPECIAL_CHARACTERS_BY_LANGUAGE: Partial<
  Record<SourceLanguage, readonly string[]>
> = {
  [SourceLanguages.German]: ["ß", "ä", "ü", "ö", "Ä", "Ü", "Ö"],
  [SourceLanguages.Norwegian]: ["æ", "ø", "å", "Æ", "Ø", "Å"],
  [SourceLanguages.Finnish]: ["ä", "ö", "å", "Ä", "Ö", "Å"],
  [SourceLanguages.Hungarian]: [
    "á",
    "é",
    "í",
    "ó",
    "ö",
    "ő",
    "ú",
    "ü",
    "ű",
    "Á",
    "É",
    "Í",
    "Ó",
    "Ö",
    "Ő",
    "Ú",
    "Ü",
    "Ű",
  ],
  [SourceLanguages.Spanish]: ["á", "é", "í", "ñ", "ó", "ú", "ü", "¿", "¡"],
  [SourceLanguages.French]: [
    "à",
    "â",
    "ç",
    "é",
    "è",
    "ê",
    "ë",
    "î",
    "ï",
    "ô",
    "ù",
    "û",
    "ü",
    "ÿ",
    "œ",
  ],
  [SourceLanguages.Italian]: ["à", "è", "é", "ì", "ò", "ù"],
  [SourceLanguages.Portuguese]: [
    "á",
    "â",
    "ã",
    "à",
    "ç",
    "é",
    "ê",
    "í",
    "ó",
    "ô",
    "õ",
    "ú",
  ],
  [SourceLanguages.Dutch]: ["á", "é", "ë", "ï", "í", "ó", "ú"],
  [SourceLanguages.Swedish]: ["å", "ä", "ö", "Å", "Ä", "Ö"],
  [SourceLanguages.Danish]: ["æ", "ø", "å", "Æ", "Ø", "Å"],
  [SourceLanguages.Polish]: ["ą", "ć", "ę", "ł", "ń", "ó", "ś", "ź", "ż"],
  [SourceLanguages.Turkish]: ["ç", "ğ", "ı", "İ", "ö", "ş", "ü"],
} as const;

function SpecialCharacters({
  characters,
  onInsert,
}: {
  characters: readonly string[];
  onInsert: (character: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className={styles.specialCharsContainer}>
      <button
        type="button"
        className={styles.specialCharToggle}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {characters[0]}
      </button>
      <div
        className={`${styles.specialCharsWrapper} ${open ? styles.visible : ""}`}
      >
        {characters.map((char) => (
          <button
            type="button"
            key={char}
            className={styles.specialCharButton}
            onClick={() => onInsert(char)}
          >
            {char}
          </button>
        ))}
      </div>
    </div>
  );
}

export function WordInput() {
  const { t } = useI18n();
  const { currentSourceLanguage, currentTargetLanguage } = useLanguages();
  const specialCharacters =
    SPECIAL_CHARACTERS_BY_LANGUAGE[currentSourceLanguage];

  const queryClient = useQueryClient();
  const [word, setWord] = useState("");
  const [translation, setTranslation] = useState<TranslationEntry>();
  const [isLoading, setIsLoading] = useState(false);
  const [preview, setPreview] = useState<{
    original: string;
    translation: string;
  }>();
  const [error, setError] = useState<UiMessage | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeRequest = useRef<AbortController | null>(null);

  useEffect(() => () => activeRequest.current?.abort(), []);
  useEffect(() => {
    const loadDraft = (event?: Event) => {
      const eventText =
        event instanceof CustomEvent && typeof event.detail === "string"
          ? event.detail
          : "";
      let storedText = "";
      try {
        storedText = localStorage.getItem("translationDraft") ?? "";
        if (storedText) localStorage.removeItem("translationDraft");
      } catch {
        /* Storage is optional. */
      }
      const nextText = eventText || storedText;
      if (nextText) {
        setWord(nextText);
        setTranslation(undefined);
        setPreview(undefined);
        setError(null);
      }
    };

    loadDraft();
    window.addEventListener("gooseberry:translation-draft", loadDraft);
    return () =>
      window.removeEventListener("gooseberry:translation-draft", loadDraft);
  }, []);

  const historyQuery = useInfiniteQuery({
    queryKey: HISTORY_QUERY_KEY,
    queryFn: fetchHistoryPage,
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const history = useMemo(
    () => historyQuery.data?.pages.flatMap((page) => page.history) ?? [],
    [historyQuery.data],
  );

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setWord(e.target.value);
  };

  const clearInput = () => {
    setWord("");
    requestAnimationFrame(() =>
      inputRef.current?.focus({ preventScroll: true }),
    );
  };

  const insertSpecialChar = (char: string) => {
    setWord((prevWord) => prevWord + char);
    // Focus the input field after inserting the character
    if (inputRef.current) {
      inputRef.current.focus({ preventScroll: true });
    }
  };

  async function translate() {
    if (activeRequest.current || !word.trim()) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setError(null);
    setTranslation(undefined);
    setPreview({ original: word, translation: "" });
    setIsLoading(true);
    let receivedResult = false;
    try {
      const response = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          text: word,
          sourceLanguage: currentSourceLanguage,
          targetLanguage: currentTargetLanguage,
        }),
      });
      if (!response.ok) {
        const body = await response.json();
        throw errorFromResponse(body, "errors.translationFailedPleaseTryAgain");
      }
      if (!response.body)
        throw new MessageError("errors.streamingIsUnavailablePleaseTryAgain");
      for await (const value of readJsonLines(response.body)) {
        if (!value || typeof value !== "object")
          throw new MessageError("errors.invalidTranslationResponse");
        const event = value as Record<string, unknown>;
        if (event.type === "preview" && !receivedResult) {
          setPreview({
            original:
              typeof event.original === "string" && event.original
                ? event.original
                : word,
            translation:
              typeof event.translation === "string" ? event.translation : "",
          });
        } else if (event.type === "result" && !receivedResult) {
          const entry = {
            ...TranslationResponseSchema.parse(event.response),
            sourceLang: getLanguageCode(currentSourceLanguage),
            targetLang: getLanguageCode(currentTargetLanguage),
          };
          receivedResult = true;
          setTranslation(entry);
          setPreview(undefined);
        } else if (event.type === "done") {
          void queryClient.resetQueries({ queryKey: HISTORY_QUERY_KEY });
        } else if (event.type === "error") {
          throw errorFromResponse(event, "errors.translationFailed2");
        }
      }
      if (!receivedResult)
        throw new MessageError(
          "errors.connectionInterruptedTheTranslationIsIncompletePleaseTryAgain",
        );
    } catch (error) {
      if (!controller.signal.aborted && !receivedResult) {
        setError(
          messageFromError(error, "errors.translationFailedPleaseTryAgain"),
        );
      }
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setIsLoading(false);
      }
    }
  }

  const handleKeyUp = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && word.trim()) {
      await translate();
    }
  };

  function loadHistoryItem(entry: TranslationEntry) {
    if (activeRequest.current) return;
    setPreview(undefined);
    setError(null);
    try {
      // Validate if the entry matches the TranslationResponse schema
      const validEntry = TranslationResponseSchema.parse(entry);

      // If valid, set it as the translation
      setTranslation({
        ...validEntry,
        sourceLang: entry.sourceLang,
        targetLang: entry.targetLang,
      });
    } catch (error) {
      console.error("Invalid entry format:", error);
      alert(t("errors.historyItemInvalid"));
    }
  }

  return (
    <div className={styles.container}>
      {specialCharacters && (
        <SpecialCharacters
          key={currentSourceLanguage}
          characters={specialCharacters}
          onInsert={insertSpecialChar}
        />
      )}
      <div className={styles.searchBar}>
        <div className={styles.inputWrapper}>
          <input
            className={styles.input}
            ref={inputRef}
            type="text"
            value={word}
            onChange={handleInputChange}
            onKeyUp={handleKeyUp}
            placeholder={t("wordInput.enterValueText", {
              value0: t(languageLabelKey(currentSourceLanguage)),
            })}
            disabled={isLoading}
          />
          {word && !isLoading ? (
            <button
              type="button"
              className={styles.clearButton}
              onClick={clearInput}
              aria-label={t("wordInput.clearInput")}
              title={t("wordInput.clearInput")}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 7l10 10M17 7 7 17" />
              </svg>
            </button>
          ) : null}
        </div>
        <button
          className={styles.translateButton}
          onClick={translate}
          disabled={isLoading || !word.trim()}
        >
          {isLoading ? t("wordInput.translating") : t("textAnalyzer.translate")}
        </button>
      </div>
      <div className={styles.translation}>
        {preview && (
          <section
            className={styles.streamingCard}
            aria-label={t("wordInput.translationInProgress")}
            aria-busy={isLoading}
          >
            <div className={styles.streamStatus} role="status">
              {isLoading && (
                <span className={styles.statusDot} aria-hidden="true" />
              )}
              {error
                ? t("wordInput.incompleteTranslation")
                : preview.translation
                  ? t("wordInput.addingDetailsExamples")
                  : t("wordInput.preparingYourTranslation")}
            </div>
            <h2 className={styles.streamOriginal}>{preview.original}</h2>
            <div className={styles.streamTranslation}>
              {preview.translation ||
                (isLoading && (
                  <span className={styles.skeleton} aria-hidden="true" />
                ))}
            </div>
            {isLoading && (
              <div className={styles.streamDetails} aria-hidden="true">
                <span className={styles.streamLabel}>
                  {t("wordInput.languageNotesExamples")}
                </span>
                <span className={styles.skeleton} />
                <span
                  className={`${styles.skeleton} ${styles.shortSkeleton}`}
                />
              </div>
            )}
          </section>
        )}
        {error && (
          <div className={styles.streamError} role="alert">
            {t(error.key, error.values)}
          </div>
        )}
        {translation && (
          <section
            className={`${styles.streamingCard} ${styles.completedCard}`}
            aria-label={t("cardEditor.translation")}
          >
            <StructuredResponseDisplay
              response={translation}
              sourceLang={translation.sourceLang}
              targetLang={translation.targetLang}
            />
          </section>
        )}
      </div>

      <div className={styles.history}>
        <h3>{t("wordInput.history")}</h3>
        {historyQuery.isPending && history.length === 0 ? (
          <p role="status">{t("wordInput.loadingHistory")}</p>
        ) : historyQuery.isError && history.length === 0 ? (
          <div className={styles.historyError} role="alert">
            <span>{t("wordInput.couldnTLoadHistory")}</span>
            <button type="button" onClick={() => void historyQuery.refetch()}>
              {t("reviewSession.retry")}
            </button>
          </div>
        ) : history.length === 0 ? (
          <p>{t("wordInput.noHistoryAvailable")}</p>
        ) : (
          <>
            <HistoryList
              entries={history}
              disabled={isLoading}
              hasNextPage={historyQuery.hasNextPage}
              isFetchingNextPage={historyQuery.isFetchingNextPage}
              isFetchNextPageError={historyQuery.isFetchNextPageError}
              reachedEnd={
                historyQuery.isSuccess &&
                !historyQuery.hasNextPage &&
                !historyQuery.isFetchNextPageError
              }
              onLoadMore={historyQuery.fetchNextPage}
              onRetry={historyQuery.fetchNextPage}
              onSelect={loadHistoryItem}
            />
            {historyQuery.isError && !historyQuery.isFetchNextPageError && (
              <div className={styles.historyError} role="alert">
                <span>{t("wordInput.couldnTRefreshAllHistory")}</span>
                <button
                  type="button"
                  onClick={() => void historyQuery.refetch()}
                >
                  {t("reviewSession.retry")}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
