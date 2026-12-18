import { headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { auth } from "@/auth";
import { getOrInitializeUserLocale } from "@/db/profileRepo";
import { detectUiLocale } from "./locale";
import en from "../../messages/en.json";
import ru from "../../messages/ru.json";

// Keep inspector copy out of the catalogs sent to ordinary clients.
const { studyQueue: _studyQueue, ...regularMessages } = en;

export default getRequestConfig(async () => {
  const session = await auth();
  const detected = detectUiLocale((await headers()).get("accept-language"));
  // Settings are authoritative even when an authentication session is older.
  const locale = session?.user?.id
    ? await getOrInitializeUserLocale(session.user.id, detected)
    : detected;
  const english =
    process.env.NODE_ENV === "development" || session?.user?.isAdmin
      ? en
      : regularMessages;
  // English is also the per-message fallback while a catalog is being extended.
  const messages =
    locale === "ru"
      ? Object.fromEntries(
          Object.entries(english).map(([namespace, values]) => [
            namespace,
            { ...values, ...ru[namespace as keyof typeof ru] },
          ]),
        )
      : english;
  return { locale, messages };
});
