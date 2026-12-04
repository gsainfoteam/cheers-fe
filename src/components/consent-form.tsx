import { useMemo, useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { consentListQuery, useSubmitConsent, type Consent } from "@/api";
import { action } from "@/components/ui/action";
import { CheckRow } from "@/components/ui/check-row";
import {
  DialogBodySkeleton,
  ResponsiveDialog,
} from "@/components/ui/responsive-dialog";
import { isLegalDoc, toEmbedUrl, type LegalDoc } from "@/lib/legal";
import { cn } from "@/lib/utils";

/**
 * 약관 동의 카드 — 전체 동의, 약관별 체크, 본문 다이얼로그, 저장 버튼.
 *
 * 두 화면이 쓴다.
 * - `/onboarding/terms`: 가입 첫 단계(`next_step = consent`)
 * - `/consent`: 가입을 마친 뒤 필수 약관이 개정됐을 때(`consent_required`)
 *
 * 머리말(제목·진행 막대), 감싸는 껍데기, 저장 뒤 어디로 갈지만 화면마다
 * 다르다. 그래서 그것들은 화면이 갖고, 동의를 모으고 보내는 일은 여기 하나에 둔다.
 *
 * 약관 목록은 부르는 쪽 라우트의 loader 가 미리 받아 둔다.
 */
export function ConsentForm({
  onDone,
  submitLabel = "동의하고 다음",
}: {
  /** 저장이 끝나고 내 정보(`next_step`·`consent_required`)를 새로 받은 뒤 불린다 */
  onDone: () => void;
  submitLabel?: string;
}) {
  const { data: consents } = useSuspenseQuery(consentListQuery());
  const submit = useSubmitConsent();

  const [agreed, setAgreed] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(consents.map((c) => [c.type, c.agreed]))
  );
  /** 열려 있는 약관 본문. 닫혀 있으면 null */
  const [opened, setOpened] = useState<Consent | null>(null);

  const allChecked = consents.every((c) => agreed[c.type]);
  /** 필수를 다 체크해야 넘어간다. 선택 항목은 막지 않는다 */
  const canSubmit = useMemo(
    () => consents.every((c) => !c.is_required || agreed[c.type]),
    [consents, agreed]
  );

  const toggleAll = () => {
    const next = !allChecked;
    setAgreed(Object.fromEntries(consents.map((c) => [c.type, next])));
  };

  const save = () => {
    submit.mutate(
      {
        consents: consents.map((c) => ({
          type: c.type,
          version: c.version,
          agreed: Boolean(agreed[c.type]),
        })),
      },
      // 훅의 onSuccess 가 내 정보를 다시 받아 온 뒤에 불린다
      { onSuccess: onDone }
    );
  };

  return (
    <>
      {/* 감싸는 껍데기(가입 화면의 카드, 재동의 모달)는 부르는 쪽이 준다 */}
      <div className="flex flex-col gap-7">
        {/* 피그마 `Action / consentChecked` — 전체 동의 */}
        <CheckRow label="전체 동의" checked={allChecked} onChange={toggleAll} />

        <div className="bg-line h-px" />

        {/* 피그마 `Required agreements` */}
        <div className="flex flex-col gap-4">
          {consents.map((consent) => (
            <CheckRow
              key={consent.type}
              label={labelOf(consent)}
              checked={Boolean(agreed[consent.type])}
              onChange={() =>
                setAgreed((prev) => ({
                  ...prev,
                  [consent.type]: !prev[consent.type],
                }))
              }
              onOpen={() => setOpened(consent)}
            />
          ))}
        </div>

        <button
          type="button"
          className={cn(action(), "w-full")}
          disabled={!canSubmit || submit.isPending}
          onClick={save}
        >
          {submit.isPending ? "저장 중…" : submitLabel}
        </button>

        {submit.error ? (
          <p role="alert" className="text-body-sm text-danger">
            동의 저장에 실패했습니다. 다시 시도해 주세요.
          </p>
        ) : null}
      </div>

      {/* 약관 본문. 설계 5.3 대로 PC 는 모달, 모바일은 전체 화면이다 */}
      <ResponsiveDialog
        open={opened !== null}
        onOpenChange={(next) => !next && setOpened(null)}
        title={opened ? nameOf(opened) : ""}
        bleed
      >
        {opened ? (
          // 약관마다 새로 마운트해야 로딩 상태가 처음부터 다시 돈다
          <TermsFrame
            key={opened.type}
            title={nameOf(opened)}
            src={urlOf(opened)}
          />
        ) : null}
      </ResponsiveDialog>
    </>
  );
}

const CONSENT_LABEL: Record<LegalDoc, string> = {
  tos: "서비스 이용약관",
  privacy: "개인정보 수집·이용 동의",
};

function nameOf(consent: Consent): string {
  return isLegalDoc(consent.type) ? CONSENT_LABEL[consent.type] : consent.type;
}

function labelOf(consent: Consent): string {
  const name = nameOf(consent);
  return consent.is_required ? `[필수] ${name}` : name;
}

/**
 * iframe 에 넣을 본문 주소. 서버가 준 `url` 을 쓴다 — 약관이 개정되면 서버가
 * 새 버전 주소를 주므로, 보여주는 본문과 동의하는 `version` 이 어긋나지 않는다.
 * 약관 사이트 자체 헤더가 빠진 `/embedded/` 판으로 바꿔 넣는다
 */
function urlOf(consent: Consent): string {
  return toEmbedUrl(consent.url);
}

/**
 * 외부 약관 페이지(terms.gistory.me)를 그대로 끼워 보여준다.
 *
 * 본문을 받아와 다시 그리지 않고 iframe 을 쓰는 이유: 그 페이지는 완성된
 * HTML 문서(자체 스타일·목차)라서, 가져와 파싱하면 약관 사이트가 바뀔
 * 때마다 이쪽도 따라 고쳐야 한다. 그 서버는 `X-Frame-Options` /
 * `frame-ancestors` 를 걸지 않아 임베딩이 막히지 않는다(2026-11-14 확인).
 *
 * iframe 이 첫 화면을 그릴 때까지는 시안의 "불러오는 중" 화면
 * (`335:6348` / `335:6313`, `Loading paragraph`)을 위에 덮어 둔다.
 * `sandbox` 는 페이지가 쓰는 스크립트와 목차 앵커, 새 창 링크만 허용하고
 * **최상위 창을 이동시키는 것은 막는다.**
 */
function TermsFrame({ title, src }: { title: string; src: string }) {
  const [loaded, setLoaded] = useState(false);

  return (
    <>
      {/* iframe 안은 다른 사이트라 스타일을 못 넣는다. 바깥에 헤더와 같은 여백을 준다 */}
      <div className="absolute inset-0 px-5 py-4 lg:px-8 lg:py-5">
        <iframe
          src={src}
          title={`${title} 전문`}
          onLoad={() => setLoaded(true)}
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="strict-origin-when-cross-origin"
          className="size-full border-0"
        />
      </div>
      {loaded ? null : (
        // 기본 본문 영역과 같은 여백 — `bleed` 라서 여기서 직접 준다
        <div className="bg-surface absolute inset-0 flex flex-col gap-6 px-5 py-6 lg:px-8">
          <DialogBodySkeleton />
        </div>
      )}
    </>
  );
}
