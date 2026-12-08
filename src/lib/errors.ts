import { useI18n } from "../i18n";

interface RpcError {
  code?: number;
  shortMessage?: string;
  message?: string;
  details?: string;
  cause?: { shortMessage?: string; message?: string };
}

const RPC_PATTERN = /fetch failed|failed to fetch|http request failed|econnrefused|connect error|connection refused|timeout|network error/i;
const RANGE_PATTERN = /internal error|request limit|fork error|block range|range too large|exceed.*range/i;

export function errorMessage(error: unknown): string {
  const { t } = useI18n();
  const err = error as RpcError;
  const raw = [err?.message, err?.details, err?.shortMessage, err?.cause?.message, err?.cause?.shortMessage]
    .filter(Boolean)
    .join(" ");

  if (err?.code === 4001 || /user rejected|rejected the request/i.test(raw)) return t("errors.rejected");
  if (RPC_PATTERN.test(raw)) return t("errors.rpc");
  if (RANGE_PATTERN.test(raw)) return t("errors.range");

  return err?.shortMessage ?? err?.cause?.shortMessage ?? err?.message ?? String(error);
}
