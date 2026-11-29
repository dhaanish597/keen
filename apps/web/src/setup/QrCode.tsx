import { encode } from "uqr";
import { useI18n } from "../i18n/I18nProvider.tsx";
/** The dark modules of a QR code for `text`, as rows of booleans (no border). */
export const qrMatrix = (text: string): readonly (readonly boolean[])[] => encode(text, { ecc: "M", border: 0 }).data;
/** One path: a 1 x 1 square for every dark module. Parsed back in tests to prove what was encoded. */
export function qrPath(matrix: readonly (readonly boolean[])[]): string {
  return matrix.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join("");
}
const QUIET = 4;
/** A QR code that is always black on white, in night and calm modes, so any camera can read it. */
export function QrCode({ text, labelKey = "setup.pair.qr_label" }: Readonly<{ text: string; labelKey?: string }>) {
  const { t } = useI18n();
  const matrix = qrMatrix(text);
  const size = matrix.length + QUIET * 2;
  return (
    <svg
      role="img"
      aria-label={t(labelKey)}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className="w-full max-w-72 self-center"
    >
      <rect width={size} height={size} style={{ fill: "var(--color-paper)" }} />
      <path transform={`translate(${QUIET} ${QUIET})`} d={qrPath(matrix)} style={{ fill: "var(--color-mourning)" }} />
    </svg>
  );
}
