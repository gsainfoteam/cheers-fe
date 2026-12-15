import { useEffect, useRef, useState } from "react";
import checkIcon from "@/assets/icons/check.svg";
import { cn } from "@/lib/utils";

/**
 * 값을 클립보드에 복사하는 작은 버튼. 피그마 `복사 버튼`(보낸 신청 내용 2순위 개선안).
 *
 * 누르면 2초 동안 `복사됨`으로 바뀐다. 모바일은 글자 없이 아이콘만이고, 복사되면
 * 아이콘이 체크로 바뀐다. 결과는 `aria-live` 로 화면 읽기 프로그램에도 알린다.
 */
export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  const timer = useRef<number>(undefined);

  // 언마운트하면 남은 타이머를 지운다
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      // 성공할 때마다 2초를 새로 센다
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // 복사 권한이 없으면 값이 화면에 보이므로 그대로 둔다
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={`${label} 복사`}
        className={cn(
          "border-line bg-surface text-body-sm text-ink-soft flex h-8 shrink-0 items-center justify-center gap-1 rounded-md border px-2",
          "max-lg:size-11 max-lg:border-0 max-lg:bg-transparent max-lg:p-0"
        )}
      >
        {copied ? (
          <img src={checkIcon} alt="" className="size-4.5" />
        ) : (
          <CopyIcon className="size-4.5" />
        )}
        <span className="max-lg:hidden">{copied ? "복사됨" : "복사"}</span>
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? `${label}을(를) 복사했어요` : ""}
      </span>
    </>
  );
}

function CopyIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <rect x="6.5" y="6.5" width="8.5" height="8.5" rx="1.5" />
      <path d="M11.5 6.5V4A1.5 1.5 0 0 0 10 2.5H4A1.5 1.5 0 0 0 2.5 4v6A1.5 1.5 0 0 0 4 11.5h2.5" />
    </svg>
  );
}
