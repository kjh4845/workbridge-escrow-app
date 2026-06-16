export function formatAmount(value: string | undefined) {
  if (!value) return "-";
  try {
    const raw = BigInt(value);
    const whole = raw / 1_000_000n;
    const fraction = raw % 1_000_000n;
    const fractionText = fraction === 0n ? "" : `.${fraction.toString().padStart(6, "0").replace(/0+$/, "")}`;
    return `${whole.toLocaleString()}${fractionText}`;
  } catch {
    return value;
  }
}

export function formatDate(value: string | undefined, locale: "ko" | "en") {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric"
  }).format(date);
}

export function shortenAddress(value: string | undefined) {
  if (!value) return "-";
  if (value.length <= 12) return value;
  return `${value.slice(0, 6)}...${value.slice(-4)}`;
}

export function tokenAmountToUnits(value: string) {
  const text = value.trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,6})?$/.test(text)) return undefined;
  const [whole, fraction = ""] = text.split(".");
  const amount = BigInt(whole) * 1_000_000n + BigInt(fraction.padEnd(6, "0"));
  return amount > 0n ? amount : undefined;
}
