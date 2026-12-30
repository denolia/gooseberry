"use client";
import type { UiMessage } from "@/i18n/messages";
import { messageFromError, errorFromResponse } from "@/i18n/errors";

import { useI18n } from "@/i18n/client";

import {
  ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { EllipsisVertical } from "lucide-react";
import { TranslationResponse } from "@/app/utils/translationSchema";
import { noteContent, type VocabularyNote } from "@/lib/vocabulary/note";
import { noteFromTranslation } from "@/app/utils/cardDraft";
import { saveNote, type SavedNote } from "./noteClient";
import { NoteSaveError } from "./NoteSaveError";
import { CardEditor } from "./CardEditor";
import { useWordSets, type WordSetOption as WordSet } from "./useWordSets";
import { WordSetPicker } from "./WordSetPicker";
import styles from "./TranslationCard.module.css";

export function TranslationCard({
  response,
  sourceLang,
  targetLang,
  prepareCard,
  actions = [],
  children,
}: {
  response: TranslationResponse;
  sourceLang?: string;
  targetLang?: string;
  prepareCard?: () => Promise<VocabularyNote>;
  actions?: { label: string; onSelect: () => void }[];
  children: ReactNode;
}) {
  const { t } = useI18n();
  const { data: session } = useSession();
  const client = useQueryClient();
  const editorId = useId();
  const pickerId = useId();
  const actionsMenuId = useId();
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState("");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [setSearch, setSetSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const preparedCard = useRef(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const mainActionRef = useRef<HTMLButtonElement>(null);
  const pickerTriggerRef = useRef<HTMLButtonElement>(null);
  const actionsTriggerRef = useRef<HTMLButtonElement>(null);
  const actionsMenuRef = useRef<HTMLDivElement>(null);
  const openAtEnd = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const newSetNameRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<UiMessage | null>(null);
  const [saved, setSaved] = useState<
    Record<string, { fingerprint: string; id: string; contentRevision: number }>
  >({});
  const [draft, setDraft] = useState<VocabularyNote>(() =>
    noteFromTranslation(response),
  );
  const storageKey = `anki:last-set:${session?.user?.id}:${sourceLang}:${targetLang}`;
  const sets = useWordSets(session?.user?.id);
  const compatible = (sets.data ?? []).filter(
    (s) => s.sourceLang === sourceLang && s.targetLang === targetLang,
  );
  let remembered = "";
  try {
    remembered = window.localStorage.getItem(storageKey) ?? "";
  } catch {
    /* Storage is optional. */
  }
  const setId =
    compatible.find((s) => s.id === selected)?.id ??
    compatible.find((s) => s.id === remembered)?.id ??
    compatible[0]?.id ??
    "";
  const fingerprint = JSON.stringify(draft);
  const isSaved = saved[setId]?.fingerprint === fingerprint;

  function closePicker({ restoreFocus = false } = {}) {
    setPickerOpen(false);
    setSetSearch("");
    setCreating(false);
    setName("");
    if (restoreFocus) {
      window.requestAnimationFrame(() => pickerTriggerRef.current?.focus());
    }
  }

  function openPicker(startCreating = compatible.length === 0) {
    setActionsOpen(false);
    if (!sourceLang || !targetLang) {
      setEditing(true);
      return;
    }
    setError(null);
    setCreating(startCreating);
    setSetSearch("");
    setPickerOpen(true);
  }

  function closeActions({ restoreFocus = false } = {}) {
    setActionsOpen(false);
    if (restoreFocus) {
      window.requestAnimationFrame(() =>
        actionsTriggerRef.current?.focus({ preventScroll: true }),
      );
    }
  }

  function openActions(last = false) {
    closePicker();
    openAtEnd.current = last;
    setActionsOpen(true);
  }

  function focusAction(key: string) {
    const items = Array.from(
      actionsMenuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]',
      ) ?? [],
    );
    const current = items.findIndex((item) => item === document.activeElement);
    const index =
      key === "Home"
        ? 0
        : key === "End"
          ? items.length - 1
          : (current + (key === "ArrowDown" ? 1 : -1) + items.length) %
            items.length;
    items[index]?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    if (!actionsOpen) return;
    const menu = actionsMenuRef.current;
    const trigger = actionsTriggerRef.current;
    if (!menu || !trigger) return;

    // The top layer escapes the translation popup's scrolling viewport while
    // keeping the menu inside the card for outside-click and keyboard handling.
    menu.showPopover?.();
    const viewport = window.visualViewport;
    const viewportLeft = viewport?.offsetLeft ?? 0;
    const viewportTop = viewport?.offsetTop ?? 0;
    const viewportWidth = viewport?.width ?? window.innerWidth;
    const viewportHeight = viewport?.height ?? window.innerHeight;
    const edge = 8;
    const gap = 6;
    menu.style.maxWidth = `${Math.max(0, viewportWidth - edge * 2)}px`;
    menu.style.maxHeight = `${Math.max(0, viewportHeight - edge * 2)}px`;
    const anchor = trigger.getBoundingClientRect();
    const size = menu.getBoundingClientRect();
    const roomBelow = viewportTop + viewportHeight - edge - anchor.bottom - gap;
    const roomAbove = anchor.top - gap - viewportTop - edge;
    const preferredTop =
      roomBelow >= size.height || roomBelow >= roomAbove
        ? anchor.bottom + gap
        : anchor.top - gap - size.height;
    menu.style.left = `${Math.max(
      viewportLeft + edge,
      Math.min(
        anchor.right - size.width,
        viewportLeft + viewportWidth - edge - size.width,
      ),
    )}px`;
    menu.style.top = `${Math.max(
      viewportTop + edge,
      Math.min(preferredTop, viewportTop + viewportHeight - edge - size.height),
    )}px`;
    focusAction(openAtEnd.current ? "End" : "Home");

    const onPointerDown = (event: PointerEvent) => {
      if (!pickerRef.current?.contains(event.target as Node)) closeActions();
    };
    const onScroll = (event: Event) => {
      if (event.target === window || !menu.contains(event.target as Node)) {
        closeActions({ restoreFocus: true });
      }
    };
    const onResize = () => closeActions({ restoreFocus: true });
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    viewport?.addEventListener("resize", onResize);
    viewport?.addEventListener("scroll", onResize);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
      viewport?.removeEventListener("resize", onResize);
      viewport?.removeEventListener("scroll", onResize);
      if (
        menu.isConnected &&
        typeof menu.showPopover === "function" &&
        menu.matches(":popover-open")
      ) {
        menu.hidePopover();
      }
    };
  }, [actionsOpen]);

  useEffect(() => {
    if (!pickerOpen) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!busy && !pickerRef.current?.contains(event.target as Node)) {
        closePicker();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        closePicker({ restoreFocus: true });
      }
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [busy, pickerOpen]);

  useEffect(() => {
    if (!pickerOpen) return;
    window.requestAnimationFrame(() => {
      if (creating || compatible.length === 0) {
        newSetNameRef.current?.focus();
      } else {
        searchRef.current?.focus();
      }
    });
  }, [compatible.length, creating, pickerOpen]);

  function rememberSaved(destination: string, item: SavedNote) {
    const savedNote = noteContent(item);
    setDraft(savedNote);
    setSaved((old) => ({
      ...old,
      [destination]: {
        fingerprint: JSON.stringify(savedNote),
        id: item.id,
        contentRevision: item.contentRevision,
      },
    }));
    setError(null);
  }

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      let nextDraft = draft;
      if (prepareCard && !preparedCard.current) {
        nextDraft = await prepareCard();
        preparedCard.current = true;
        setDraft(nextDraft);
      }
      let destination = setId;
      if (creating || !destination) {
        const res = await fetch("/api/word-sets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim(), sourceLang, targetLang }),
        });
        const data = await res.json();
        if (!res.ok) throw errorFromResponse(data, "errors.couldNotCreateSet");
        destination = data.wordSet.id;
        client.setQueryData<WordSet[]>(
          ["wordSets", session?.user?.id],
          (old) => [data.wordSet, ...(old ?? [])],
        );
        setSelected(destination);
        setCreating(false);
        setName("");
      }
      const item = await saveNote(
        destination,
        nextDraft,
        saved[destination] ?? { sourceLang, targetLang },
      );
      rememberSaved(destination, item);
      setEditing(false);
      try {
        localStorage.setItem(storageKey, destination);
      } catch {
        /* Saving works without storage. */
      }
      setPickerOpen(false);
      setSetSearch("");
      window.requestAnimationFrame(() => mainActionRef.current?.focus());
      client.invalidateQueries({ queryKey: ["wordSets", session?.user?.id] });
    } catch (err) {
      setError(messageFromError(err, "errors.couldNotSaveCard"));
    } finally {
      setBusy(false);
    }
  }
  const hasSavedCard = !!saved[setId];
  const destinationName = compatible.find((s) => s.id === setId)?.name;
  const canSave =
    !!sourceLang &&
    !!targetLang &&
    !sets.isPending &&
    !sets.error &&
    !busy &&
    !!draft.original.trim() &&
    !!draft.translation.trim() &&
    (!(creating || !setId) || !!name.trim());

  function primaryAction() {
    closeActions();
    if (pickerOpen) closePicker();
    if (!sourceLang || !targetLang) {
      setEditing(true);
    } else if (sets.error) {
      void sets.refetch();
    } else if (!setId) {
      openPicker(true);
    } else if (hasSavedCard) {
      setEditing(true);
    } else {
      void save();
    }
  }

  const primaryLabel = busy
    ? t("premiumTierControl.saving")
    : sets.isPending
      ? t("moveWordDialog.loadingSets")
      : sets.error
        ? t("translationCard.retryLoadingSets")
        : !sourceLang || !targetLang
          ? t("wordSetManager.editCard")
          : !destinationName
            ? t("translationCard.chooseASetToSave")
            : hasSavedCard
              ? t("translationCard.editCardInValue", {
                  value0: destinationName,
                })
              : t("translationCard.saveCardToValue", {
                  value0: destinationName,
                });

  if (!session?.user?.id) return <>{children}</>;
  const saveError = error && (
    <NoteSaveError
      error={error}
      setId={setId}
      itemId={saved[setId]?.id}
      busy={busy}
      setBusy={setBusy}
      onReload={(item) => rememberSaved(setId, item)}
    />
  );
  return (
    <section
      className={styles.container}
      aria-label={t("translationCard.translationAndAnkiCard")}
    >
      {editing && (
        <div className={styles.editor} id={editorId}>
          <div className={styles.bar}>
            <span className={styles.label}>
              {t("translationCard.ankiCard")}
            </span>
            {!sourceLang || !targetLang ? (
              <span>
                {t(
                  "translationCard.translateThisWordAgainToSaveItWithItsLanguage",
                )}
              </span>
            ) : sets.isPending ? (
              <span>{t("moveWordDialog.loadingSets")}</span>
            ) : sets.error ? (
              <button onClick={() => sets.refetch()}>
                {t("translationCard.retryLoadingSets")}
              </button>
            ) : (
              <>
                {compatible.length > 0 && (
                  <select
                    aria-label={t("translationCard.ankiSet")}
                    value={creating ? "new" : setId}
                    disabled={busy}
                    onChange={(e) => {
                      setCreating(e.target.value === "new");
                      setSelected(e.target.value);
                      setError(null);
                    }}
                  >
                    {compatible.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                    <option value="new">{t("translationCard.newSet")}</option>
                  </select>
                )}
                {(creating || !compatible.length) && (
                  <input
                    aria-label={t("translationCard.newSetName")}
                    placeholder={t("importDeck.setName")}
                    maxLength={200}
                    value={name}
                    disabled={busy}
                    onChange={(e) => setName(e.target.value)}
                  />
                )}
                <button
                  className={styles.primary}
                  disabled={!canSave || (isSaved && !creating)}
                  onClick={save}
                >
                  {busy
                    ? t("premiumTierControl.saving")
                    : hasSavedCard && !creating
                      ? t("translationCard.saveChanges")
                      : t("translationCard.saveCard")}
                </button>
              </>
            )}
            <button disabled={busy} onClick={() => setEditing(false)}>
              {t("translationCard.closeEditor")}
            </button>
            <Link href={hasSavedCard ? `/anki/${setId}` : "/anki"}>
              {hasSavedCard
                ? t("translationCard.viewSet")
                : t("translationCard.yourSets")}
            </Link>
          </div>
          {saveError}
          {sourceLang && targetLang && (
            <CardEditor value={draft} onChange={setDraft} disabled={busy} />
          )}
        </div>
      )}
      <div className={styles.resultRow}>
        <div className={styles.meaning}>{children}</div>
        {!editing && (
          <div
            className={styles.actionArea}
            ref={pickerRef}
            onKeyDown={(event) => {
              if (!actionsOpen) return;
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                closeActions({ restoreFocus: true });
              } else if (event.key === "Tab") {
                closeActions();
                actionsTriggerRef.current?.focus({ preventScroll: true });
              } else if (
                ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)
              ) {
                event.preventDefault();
                focusAction(event.key);
              }
            }}
          >
            <div className={styles.actionButtons}>
              <div className={styles.splitButton}>
                <button
                  ref={mainActionRef}
                  type="button"
                  className={`${styles.mainAction} ${hasSavedCard ? styles.editAction : styles.primary}`}
                  disabled={busy || sets.isPending}
                  title={primaryLabel}
                  aria-expanded={hasSavedCard ? editing : undefined}
                  aria-controls={hasSavedCard ? editorId : undefined}
                  onClick={primaryAction}
                >
                  <span>{primaryLabel}</span>
                </button>
                {sourceLang && targetLang && (
                  <button
                    ref={pickerTriggerRef}
                    type="button"
                    className={`${styles.pickerTrigger} ${hasSavedCard ? styles.editAction : styles.primary}`}
                    disabled={busy || sets.isPending}
                    aria-label={
                      destinationName
                        ? t("translationCard.chooseAnkiSetCurrentSetValue", {
                            value0: destinationName,
                          })
                        : t("translationCard.chooseAnAnkiSet")
                    }
                    aria-expanded={pickerOpen}
                    aria-controls={pickerId}
                    onClick={() => {
                      if (pickerOpen) closePicker();
                      else openPicker();
                    }}
                  >
                    <span className={styles.chevron} aria-hidden="true" />
                  </button>
                )}
              </div>
              {actions.length > 0 && (
                <button
                  ref={actionsTriggerRef}
                  type="button"
                  className={styles.actionsTrigger}
                  aria-label={t("translationCard.moreTranslationActions")}
                  title={t("translationCard.moreTranslationActions")}
                  aria-haspopup="menu"
                  aria-expanded={actionsOpen}
                  aria-controls={actionsMenuId}
                  disabled={busy}
                  onClick={() => (actionsOpen ? closeActions() : openActions())}
                  onKeyDown={(event) => {
                    if (
                      !actionsOpen &&
                      (event.key === "ArrowDown" || event.key === "ArrowUp")
                    ) {
                      event.preventDefault();
                      openActions(event.key === "ArrowUp");
                    }
                  }}
                >
                  <EllipsisVertical
                    size={18}
                    aria-hidden="true"
                    focusable="false"
                  />
                </button>
              )}
            </div>
            {actions.length > 0 && actionsOpen && (
              <div
                ref={actionsMenuRef}
                id={actionsMenuId}
                role="menu"
                aria-label={t("translationCard.translationActions")}
                className={styles.actionsMenu}
                popover="manual"
              >
                {actions.map(({ label, onSelect }) => (
                  <button
                    key={label}
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    onClick={() => {
                      closeActions();
                      // A dialog opened by the action should return focus to the trigger.
                      actionsTriggerRef.current?.focus({ preventScroll: true });
                      onSelect();
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {pickerOpen && (
              <div
                id={pickerId}
                className={styles.setPicker}
                role="dialog"
                aria-label={t("translationCard.chooseAnAnkiSet")}
              >
                <div className={styles.pickerHeader}>
                  <strong>{t("translationCard.saveCardTo")}</strong>
                  <span className={styles.languagePair}>
                    {sourceLang?.toUpperCase()} → {targetLang?.toUpperCase()}
                  </span>
                </div>

                {sets.error ? (
                  <div className={styles.pickerMessage}>
                    <span>{t("moveWordDialog.couldNotLoadYourSets")}</span>
                    <button type="button" onClick={() => sets.refetch()}>
                      {t("moveWordDialog.tryAgain")}
                    </button>
                  </div>
                ) : creating || compatible.length === 0 ? (
                  <form
                    className={styles.createSetForm}
                    onSubmit={(event) => {
                      event.preventDefault();
                      void save();
                    }}
                  >
                    {compatible.length > 0 && (
                      <button
                        type="button"
                        className={styles.backButton}
                        disabled={busy}
                        onClick={() => {
                          setCreating(false);
                          setName("");
                        }}
                      >
                        {t("translationCard.backToSets")}
                      </button>
                    )}
                    <label htmlFor={`${pickerId}-new-set`}>
                      {t("translationCard.newSetName")}
                    </label>
                    <input
                      ref={newSetNameRef}
                      id={`${pickerId}-new-set`}
                      maxLength={200}
                      placeholder={t("translationCard.forExampleMyWords")}
                      value={name}
                      disabled={busy}
                      onChange={(event) => setName(event.target.value)}
                    />
                    <button
                      type="submit"
                      className={styles.createAndSave}
                      disabled={!canSave}
                    >
                      {busy
                        ? t("translationCard.creatingAndSaving")
                        : t("translationCard.createAndSaveCard")}
                    </button>
                  </form>
                ) : (
                  <>
                    <WordSetPicker
                      sets={compatible}
                      selectedId={setId}
                      onSelect={(id) => {
                        setSelected(id);
                        setError(null);
                        closePicker({ restoreFocus: true });
                      }}
                      search={setSearch}
                      onSearchChange={setSetSearch}
                      id={`${pickerId}-search`}
                      searchRef={searchRef}
                      label={t("translationCard.compatibleSets")}
                    />
                    <div className={styles.pickerFooter}>
                      <button
                        type="button"
                        className={styles.newSetAction}
                        onClick={() => {
                          setCreating(true);
                          setName("");
                        }}
                      >
                        {t("translationCard.createNewSet")}
                      </button>
                      <Link href="/anki" onClick={() => closePicker()}>
                        {t("translationCard.manageSets")}
                      </Link>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {!editing && saveError}
      <span className={styles.srOnly} role="status">
        {isSaved
          ? t("translationCard.savedToValue", { value0: destinationName ?? "" })
          : ""}
      </span>
    </section>
  );
}
