import { useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { Link, Outlet, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import {
  isApiError,
  receivedRequestQuery,
  sentRequestQuery,
  userInfoQuery,
  type ReceivedRequestDetail,
  type SharedContact,
} from "@/api";
import companyOffice from "@/assets/brand/company-office.svg";
import checkIcon from "@/assets/icons/check.svg";
import chevronDownIcon from "@/assets/icons/chevron-down.svg";
import openNewWindowIcon from "@/assets/icons/open-new-window.svg";
import { AccessMessage } from "@/components/access-message";
import { BrandCat } from "@/components/brand-cat";
import { hashtagText } from "@/components/employee-badge-data";
import { PageContainer } from "@/components/layout/page-container";
import { ReportButton } from "@/components/report-dialog";
import { action } from "@/components/ui/action";
import { AttachmentGroup } from "@/components/ui/attachment-group";
import { CopyButton } from "@/components/ui/copy-button";
import { PROMPT_POPUP } from "@/components/ui/confirm-dialog";
import { ProfileRow } from "@/components/ui/profile-row";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { studentProfileRowsOf } from "@/features/profile/student-profile-rows";
import { mySharedContactOf } from "@/lib/mentor-contact";
import { digitsOf, formatPhone, httpUrlOrNull } from "@/lib/profile-form";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";

const detailSearchSchema = z.object({
  // 알림 링크가 알려 주는 수신자 유형. 화면 선택에만 쓰며 권한 판단에는 쓰지 않는다.
  type: z.enum(["student", "graduated"]).optional(),
});

type DetailSearch = z.infer<typeof detailSearchSchema>;

/**
 * 신청 내용. 학생은 보낸 신청 내용(1251:14994 / 1251:11094, 동기화 가이드
 * 05장 5.5), 선배는 받은 신청 내용(1237:14051 / 1237:14505, 06장 6.5).
 *
 * **학생이 보낸 신청 42 와 선배가 받은 신청 42 는 같은 객체이므로 경로도
 * 하나다** — 알림톡 딥링크를 만들 때 수신자 유형을 몰라도 된다. 부르는 API 는
 * loader 가 `me.type` 으로 고른다.
 *
 * 모양은 둘이 다르다.
 * - 학생: 목록 위에 뜨는 오버레이(데스크톱 가운데 모달, 모바일 전체 화면).
 * - 선배: **한 장짜리 화면**(06장). 목록 레이아웃이 자식이 있으면 목록을 빼고
 *   이 화면만 그린다(`applications.tsx`). 그 위에 내 연락처 공유 확인
 *   (`share`)이 뜬다 — 그래서 `<Outlet/>`.
 */
export const Route = createFileRoute("/_app/applications/$applicationId")({
  validateSearch: (search: Record<string, unknown>): DetailSearch => {
    const parsed = detailSearchSchema.safeParse(search);
    return parsed.success ? parsed.data : {};
  },
  loader: async ({ context, params }) => {
    const me = await context.queryClient.ensureQueryData(userInfoQuery());

    // 받은 신청 상세는 **첫 조회가 상태를 viewed 로 바꾼다**. 배지를 그리지
    // 않으므로 목록을 다시 받을 필요는 없다
    if (me.type === "student") {
      await context.queryClient.ensureQueryData(
        sentRequestQuery(params.applicationId)
      );
    } else {
      await context.queryClient.ensureQueryData(
        receivedRequestQuery(params.applicationId)
      );
    }
  },
  component: RouteComponent,
  errorComponent: RouteErrorComponent,
});

function RouteComponent() {
  const { applicationId } = Route.useParams();
  const navigate = useNavigate();
  const { role } = useSession();

  if (role === "mentor") {
    return (
      <>
        {/* 신청을 옮겨 가면 연락하기 상자 등 화면 상태가 남지 않도록 key 를 준다 */}
        <ReceivedDetailPage key={applicationId} applicationId={applicationId} />
        {/* 내 연락처 공유 확인(`share`)은 이 위에 뜬다 */}
        <Outlet />
      </>
    );
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => {
        if (!open) void navigate({ to: "/applications" });
      }}
      title="보낸 신청 내용"
      /*
       * 시안 머리 문구 `신청 당시의 정보예요…` 는 쓰지 않는다 — 스냅샷이
       * 아니라 지금 내 정보를 보여 주기로 했다(D5-14). 새 문구는 디자이너
       * 확인 중이라(D5-20) 사실인 첫 문장만 둔다
       */
      description="신청 당시의 정보에요. 현재 프로필과 다를 수 있어요."
      // 시안 너비 1000. 높이는 내용만큼 늘고 최대는 화면 높이 − 96(기본 max-h)
      // 신고 창이 떠 있는 동안 데스크톱은 상세를 감춘다(피그마 2132:12853)
      className="lg:h-auto lg:w-250 lg:data-nested-dialog-open:invisible"
      // 2순위 개선안: 하단 버튼 줄 없음. 닫기는 헤더 X · Esc · 바깥 클릭
      actions={false}
    >
      <SentDetail applicationId={applicationId} />
    </ResponsiveDialog>
  );
}

/* ───────────────── 선배 · 받은 신청 내용 ───────────────── */

/**
 * 피그마 `Cheers / 받은 신청 내용`(1237:14051 / 1237:14505), `수락한 커피챗`
 * (1245:16499 / 1245:16471), `연락처 공유 완료`(1245:17081 / 1245:17038).
 * 동기화 가이드 06장 6.5.
 *
 * **오버레이가 아니라 한 장짜리 화면이다.** 맨 위 `← 받은 신청 목록`, 화면
 * 제목, 학생 프로필 카드, 그 아래 `커피챗 시작하기` 묶음 — `학생 연락처`
 * (내가 먼저 연락하기, API 없음) · `내 연락처`(내 연락처 공유하기 →
 * `share-contact` → 공유 완료).
 *
 * 예전에는 `커피챗 수락하기` → 확인 상자를 거쳐야 학생 연락처가 보였다.
 * 수락 단계는 BE 와 함께 없앴다(이슈 #85) — 상세가 처음부터 학생 연락처를
 * 주고, 공유도 바로 된다.
 */
function ReceivedDetailPage({ applicationId }: { applicationId: string }) {
  const { data: request } = useSuspenseQuery(receivedRequestQuery(applicationId));

  return (
    <PageContainer className="flex flex-col items-center pt-8 pb-12 lg:pt-16 lg:pb-18">
      {/* 피그마 `Task workspace`(1216) — 사이 모바일 28 · 데스크톱 48 */}
      <div className="flex w-full flex-col gap-7 lg:w-304 lg:gap-12">
        {/* Label/Medium 14 보조색 — 정보 수정의 `← 마이페이지` 와 같은 자리 */}
        <Link to="/applications" className="text-label text-ink-soft self-start">
          ← 받은 신청 목록
        </Link>

        {/* 제목 → 카드 모바일 28 · 데스크톱 12 */}
        <section className="flex flex-col gap-7 lg:gap-3">
          {/* 시안 글자 그대로 `{이름} 학생님의 커피챗 신청`(D6-5) */}
          <h1 className="text-screen text-ink break-words">
            {request.student.name} 학생님의 커피챗 신청
          </h1>

          {/*
           * 데스크톱은 프로필을 카드(`px-8 py-6`)로 감싸고, 모바일은
           * `StudentProfile` 이 스스로 카드(`px-4 py-3`)를 그린다
           */}
          <div className="lg:bg-surface lg:border-line lg:shadow-work flex flex-col gap-7 lg:rounded-lg lg:border lg:px-8 lg:py-6">
            <StudentProfile applicationId={applicationId} request={request} />
          </div>
        </section>

        <StartCoffeeChat applicationId={applicationId} request={request} />
      </div>
    </PageContainer>
  );
}

/**
 * 피그마 `Student profile` / `Frame 37` — `학생 프로필` 줄 넷, 이력서 ·
 * 포트폴리오, `궁금한 점` 인용 상자. 줄과 첨부는 커피챗 신청 · 보낸 신청
 * 내용과 같은 `compact` 줄 · 38 상자다(04 · 05장).
 *
 * 옛 화면 아래의 `신청 당시의 프로필이에요.` 는 시안에서 없어졌다.
 */
function StudentProfile({
  applicationId,
  request,
}: {
  applicationId: string;
  request: ReceivedRequestDetail;
}) {
  const queryClient = useQueryClient();
  const { student } = request;

  /** presigned 첨부 URL 이 만료됐을 수 있어 누를 때 상세를 다시 받는다 */
  const refreshAttachments = async () =>
    (
      await queryClient.fetchQuery({
        ...receivedRequestQuery(applicationId),
        // presigned URL 의 수명을 모르므로 1분이 지났으면 새로 받는다
        staleTime: 60_000,
      })
    ).student.attachments;

  return (
    <div className="bg-surface border-line shadow-work flex flex-col gap-4 rounded-lg border px-4 py-3 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-card-title text-ink">학생 프로필</h2>
        {/* 누를 자리는 44, 줄 높이는 제목(26) 그대로 */}
        <ReportButton
          target="student"
          applicationId={applicationId}
          name={`${student.name} 학생`}
          requestedAt={request.created_at}
          className="-my-2.25"
        />
      </div>
      <dl>
        <ProfileRow label="이름" value={student.name} />
        <ProfileRow label="학과" value={student.department} />
        {/* 관심 분야는 `, `(D4-2), 태그로 입력받는 참여 활동은 `#` 태그. 빈 값은 흐린 `등록하지 않음` */}
        <ProfileRow label="관심 분야" value={student.interests.join(", ") || null} />
        <ProfileRow label="참여 활동" value={hashtagText(student.activities) || null} />
      </dl>
      <AttachmentGroup attachments={student.attachments} refresh={refreshAttachments} />

      <h2 className="text-card-title text-ink">궁금한 점</h2>
      {/* 피그마 `Student question` — 캔버스 바탕 + 왼쪽 2px 주황 띠. 보낸 신청 내용과 같은 모양 */}
      <p
        data-amp-mask
        className="bg-canvas border-brand-accent text-body text-ink border-l-2 px-4 py-3 break-words whitespace-pre-wrap"
      >
        {request.message}
      </p>
    </div>
  );
}

/**
 * 피그마 `커피챗 시작하기`(1245:16755 / 1245:16832) — 신청을 열면 바로 선다.
 * 두 카드가 같은 모양이다: 제목 + 설명, 이메일 · 전화번호 줄, 오른쪽 아래
 * Primary 240(모바일 폭 전체). 데스크톱 좌우 반반(사이 16), 모바일 세로.
 */
function StartCoffeeChat({
  applicationId,
  request,
}: {
  applicationId: string;
  request: ReceivedRequestDetail;
}) {
  const { data: me } = useSuspenseQuery(userInfoQuery());
  // 공유하면 켠 채널의 연락처가 모두 간다(D3-3). 공유 확인과 같은 값
  const mine = mySharedContactOf(me);
  // 재학생이 고른 연락 수단만 값이 있다
  const { student } = request;
  const [contacting, setContacting] = useState(false);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-screen text-ink">커피챗 시작하기</h2>
      <div className="flex flex-col gap-4 lg:flex-row">
        {/* 피그마 `Contact choice / mailtoStudent` */}
        <ContactCard
          title="학생 연락처"
          description="학생의 연락처로 먼저 연락해요."
          email={student.email}
          phone={student.phone}
        >
          <button
            type="button"
            onClick={() => setContacting(true)}
            // 학생은 연락 수단 하나 이상이 필수라(D2-2) 둘 다 없을 일은 드물다
            disabled={!student.email && !student.phone}
            className={CARD_ACTION}
          >
            내가 먼저 연락하기
          </button>
        </ContactCard>

        {/* 피그마 `Contact choice / share` */}
        <ContactCard
          title="내 연락처"
          description="이름과 연락처를 공개해 학생이 연락할 수 있게 해요."
          email={mine.email}
          phone={mine.phone}
        >
          {request.contact_shared_at ? (
            // 피그마 `연락처 공유 완료` — Primary 비활성(muted 바탕 + 보조색 글자)
            <button type="button" disabled className={CARD_ACTION}>
              내 연락처 공유 완료
            </button>
          ) : mine.email || mine.phone ? (
            <Link
              to="/applications/$applicationId/share"
              params={{ applicationId }}
              className={CARD_ACTION}
            >
              내 연락처 공유하기
            </Link>
          ) : (
            // 시안에 없는 상태. 켠 채널이 없으면 공유는 서버가 409 로 막는다
            <button type="button" disabled className={CARD_ACTION}>
              공유할 연락처가 없어요
            </button>
          )}
        </ContactCard>
      </div>

      <ContactStudentDialog
        open={contacting}
        onOpenChange={setContacting}
        email={student.email}
        phone={student.phone}
      />
    </section>
  );
}

const CARD_ACTION = cn(action(), "w-full lg:w-60");

/** 피그마 `Contact choice` — 시안 컴포넌트 설명대로 두 카드는 같은 무게다 */
function ContactCard({
  title,
  description,
  email,
  phone,
  children,
}: {
  title: string;
  description: string;
  email: string | null;
  phone: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-surface border-line shadow-work flex min-w-0 flex-1 flex-col gap-3 rounded-lg border p-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:gap-3">
        <h3 className="text-card-title text-ink">{title}</h3>
        <p className="text-body-sm text-ink-soft">{description}</p>
      </div>
      <dl>
        <ProfileRow label="이메일" value={email} />
        <ProfileRow label="전화번호" value={phone ? formatPhone(phone) : null} />
      </dl>
      <div className="flex justify-end">{children}</div>
    </div>
  );
}

function ContactStudentDialog({
  open,
  onOpenChange,
  email,
  phone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  email: string | null;
  phone: string | null;
}) {
  const [copied, setCopied] = useState(false);
  const close = () => onOpenChange(false);

  const copyPhone = async () => {
    if (!phone) return;
    try {
      await navigator.clipboard.writeText(formatPhone(phone));
      setCopied(true);
      window.setTimeout(() => {
        setCopied(false);
        close();
      }, 1200);
    } catch {
      // 복사 권한이 없으면 번호가 카드에 보이므로 그대로 둔다
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="bg-ink-fill/44 fixed inset-0 z-60" />
        <Dialog.Popup className={PROMPT_POPUP}>
          <Dialog.Title className="text-screen text-ink text-center">
            커피챗을 시작하세요
          </Dialog.Title>
          <Dialog.Description className="text-body text-ink-soft text-center">
            학생의 연락처로 먼저 연락하여 커피챗을 시작하세요.
          </Dialog.Description>
          <div className="flex flex-col gap-2">
            {phone ? (
              <>
                <a
                  href={`sms:${digitsOf(phone)}`}
                  onClick={close}
                  className={cn(action({ variant: "secondary" }), "lg:hidden")}
                >
                  문자로 연락하기
                </a>
                <button
                  type="button"
                  onClick={() => void copyPhone()}
                  className={cn(action({ variant: "secondary" }), "hidden lg:flex")}
                >
                  {copied ? "전화번호를 복사했어요" : "전화번호 복사하기"}
                </button>
              </>
            ) : null}
            {email ? (
              <a href={`mailto:${email}`} onClick={close} className={action({ variant: "secondary" })}>
                메일로 연락하기
              </a>
            ) : null}
          </div>
          {/* 복사 결과를 화면 읽기 프로그램에도 알린다 */}
          <p className="sr-only" aria-live="polite">
            {copied ? "전화번호를 복사했어요" : ""}
          </p>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * 보낸 신청 내용(2순위 개선안, CRF-74). 맨 위에 선배 연락처 카드, 그 아래
 * `내가 보낸 신청`(궁금한 점 · 전달한 내 정보) 아코디언 — 공유 전·후 모두
 * 접힌 채 시작한다. 모달을 다시 열면 이 컴포넌트가 새로 서므로 다시 접힌다.
 */
function SentDetail({ applicationId }: { applicationId: string }) {
  const queryClient = useQueryClient();
  const { data: me } = useSuspenseQuery(userInfoQuery());
  const { data: request } = useSuspenseQuery(sentRequestQuery(applicationId));
  const withdrawn = request.graduated_withdrawn;
  const graduated = request.graduated;
  const shared = withdrawn ? null : request.shared_contact;

  const refreshAttachments = async () =>
    (
      await queryClient.fetchQuery({
        ...userInfoQuery(),
        staleTime: 60_000,
      })
    ).student?.profile?.attachments ?? [];

  return (
    <>
      {withdrawn ? (
        <WithdrawnMentorCard />
      ) : (
        <MentorContactCard
          graduated={graduated}
          shared={shared}
          nameWithReal={
            shared
              ? `${graduated.nickname}(${shared.name}) 선배`
              : `${graduated.nickname} 선배`
          }
          report={
            <ReportButton
              nested
              target="mentor"
              applicationId={applicationId}
              name={`${graduated.nickname} 선배`}
              requestedAt={request.created_at}
              className="-my-2 ml-auto"
            />
          }
        />
      )}

      <SentRequestAccordion>
        <div className="flex flex-col gap-6 lg:flex-row lg:gap-10">
          <div className="flex min-w-0 flex-1 flex-col gap-3 lg:gap-4">
            <h3 className="text-card-title text-ink">궁금한 점</h3>
            <p
              data-amp-mask
              className="bg-canvas border-brand-accent text-body text-ink border-l-2 px-4 py-3 break-words whitespace-pre-wrap"
            >
              {request.message}
            </p>
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-3 lg:gap-4">
            <h3 className="text-card-title text-ink">전달한 내 정보</h3>
            <dl>
              {studentProfileRowsOf(me).map((row) => (
                <ProfileRow key={row.label} label={row.label} value={row.value} />
              ))}
            </dl>
            <AttachmentGroup
              attachments={me.student?.profile?.attachments ?? []}
              refresh={refreshAttachments}
            />
          </div>
        </div>
      </SentRequestAccordion>
    </>
  );
}

/**
 * 피그마 `선배 연락처 · 공유됨 (강조 카드)` / `· 공유 전`. 공유 후엔 주황 강조
 * 카드 + 이메일·전화 줄(복사 버튼), 공유 전엔 연한 카드 + 기다리는 중 안내.
 */
function MentorContactCard({
  graduated,
  shared,
  nameWithReal,
  report,
}: {
  graduated: {
    company: string;
    department?: string | null;
    job: string;
    company_logo_url?: string | null;
    links: string[];
  };
  shared: SharedContact | null;
  nameWithReal: string;
  /** `선배 신고하기`. 카드 첫 줄 오른쪽 끝에 선다 */
  report: React.ReactNode;
}) {
  const [logoFailed, setLogoFailed] = useState(false);
  const logo = !logoFailed ? graduated.company_logo_url : null;
  const linkedin = httpUrlOrNull(graduated.links[0]);
  const phone = shared?.phone ? formatPhone(shared.phone) : null;

  return (
    <section
      className={cn(
        "flex flex-col gap-3 rounded-lg border p-4 lg:p-6",
        shared ? "bg-subtle border-brand-accent" : "bg-canvas border-line"
      )}
    >
      {shared ? (
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="border-brand-accent bg-surface text-label-sm text-brand flex items-center gap-1 rounded-full border px-2.5 py-1 font-bold">
              <img src={checkIcon} alt="" className="size-3.5" />
              연락처 공유됨
            </span>
            {/* 모바일은 칩 · 신고하기가 한 줄, 제목이 다음 줄이다 */}
            <h3 className="text-h3 text-ink max-lg:order-last max-lg:w-full">
              선배가 연락처를 공유했어요
            </h3>
            {report}
          </div>
          <p className="text-body-sm text-ink-soft">
            선배에게 먼저 연락해 커피챗 일정을 잡아보세요.
          </p>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <span className="bg-muted text-label-sm text-ink-soft flex items-center gap-1 rounded-full px-2.5 py-1 font-bold">
            <ClockIcon className="size-3.5" />
            연락처 기다리는 중
          </span>
          {report}
        </div>
      )}

      <div className="bg-surface border-line flex flex-col rounded-md border">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
          {/* 회사 이름이 바로 옆 글자라 로고는 꾸밈이다 */}
          <img
            src={logo ?? companyOffice}
            alt=""
            onError={logo ? () => setLogoFailed(true) : undefined}
            className="h-10 w-15 shrink-0 object-contain"
          />
          <div className="flex min-w-0 flex-1 flex-col">
            <p className="text-body text-ink break-words">{nameWithReal}</p>
            <p className="text-body-sm text-ink-soft break-words">
              {[graduated.company, graduated.department, graduated.job]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          {linkedin ? (
            <a
              href={linkedin}
              target="_blank"
              rel="noopener noreferrer"
              className="text-body-sm text-brand flex items-center gap-1 underline max-lg:w-full max-lg:pl-19"
            >
              LinkedIn 프로필 보기
              <img src={openNewWindowIcon} alt="" className="size-4" />
              <span className="sr-only">(새 탭에서 열림)</span>
            </a>
          ) : null}
        </div>

        {shared ? (
          <dl>
            <ContactLine label="이메일" value={shared.email} />
            <ContactLine label="전화번호" value={phone} />
          </dl>
        ) : null}
      </div>

      {shared ? null : (
        <p className="text-body-sm text-ink-soft">
          선배가 연락처를 공유하면 여기에 표시되고, 이메일·알림톡으로도 알려드려요.
        </p>
      )}
    </section>
  );
}

/** 값이 없으면 흐린 `등록하지 않음` 만 두고 복사 버튼은 없앤다 */
function ContactLine({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="border-line flex min-h-11 items-center gap-3 border-t px-4 py-1.5 lg:min-h-12">
      <dt className="text-label-sm text-ink-soft w-16 shrink-0 lg:w-20">{label}</dt>
      <dd
        className={cn(
          "text-body min-w-0 flex-1 break-all",
          value ? "text-ink" : "text-ink-faint"
        )}
      >
        {value ?? "등록하지 않음"}
      </dd>
      {value ? <CopyButton value={value} label={label} /> : null}
    </div>
  );
}

/**
 * 피그마 `내가 보낸 신청 (접힘/펼침)`. 머리 전체가 버튼이다. 펼치면 모달이
 * 최대 높이까지 늘고, 펼친 내용이 스크롤 영역 밖이면 부드럽게 끌어온다 — 다 들어
 * 오면 끝이 보이게, 화면보다 길면 머리가 맨 위에 오게.
 */
function SentRequestAccordion({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const reduced =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (!next) return;
    // 전환(200ms)이 끝난 뒤의 높이로 맞춘다
    window.setTimeout(
      () => {
        const el = ref.current;
        const scroller = el?.closest<HTMLElement>(".overflow-y-auto");
        if (!el || !scroller) return;
        el.scrollIntoView({
          block: el.offsetHeight > scroller.clientHeight ? "start" : "nearest",
          behavior: reduced ? "auto" : "smooth",
        });
      },
      reduced ? 0 : 200
    );
  };

  return (
    <section ref={ref} className="bg-surface border-line scroll-m-4 rounded-lg border">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-5 py-4 text-left"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-card-title text-ink">내가 보낸 신청</span>
          <span className="text-body-sm text-ink-soft">궁금한 점 · 전달한 내 정보</span>
        </span>
        <img
          src={chevronDownIcon}
          alt=""
          className={cn(
            "size-5 shrink-0 transition-transform duration-200 motion-reduce:transition-none",
            open && "rotate-180"
          )}
        />
      </button>
      <div
        className={cn(
          "grid transition-[grid-template-rows] duration-200 motion-reduce:transition-none",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        )}
      >
        <div className="min-h-0 overflow-hidden" inert={!open}>
          <div className="border-line border-t p-5">{children}</div>
        </div>
      </div>
    </section>
  );
}

function ClockIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      className={className}
    >
      <circle cx="7" cy="7" r="5.5" />
      <path d="M7 4v3l2 1.2" />
    </svg>
  );
}

function WithdrawnMentorCard() {
  return (
    <div className="bg-muted border-line flex h-60 flex-col items-center justify-center gap-4 rounded-md border p-3">
      <BrandCat sizes="60px" className="w-15" />
      {/* 시안 `더이상` 은 맞춤법대로 띄운다 */}
      <p className="text-label-sm text-ink-soft text-center">
        탈퇴한 선배의 정보는
        <br />
        더 이상 열람할 수 없어요
      </p>
    </div>
  );
}

function RouteErrorComponent({ error }: ErrorComponentProps) {
  const { role } = useSession();
  const status = isApiError(error) ? error.status : undefined;
  const { type } = Route.useSearch();
  if (
    role === "mentor" ||
    (type === "graduated" && (status === 404 || status === 403))
  ) {
    return <ReceivedErrorPage error={error} />;
  }

  return <SentErrorDialog />;
}

function ReceivedErrorPage({ error }: { error: unknown }) {
  const { applicationId } = Route.useParams();
  const { type } = Route.useSearch();
  const status = isApiError(error) ? error.status : undefined;
  const redirectPath = type
    ? `/applications/${applicationId}?type=${type}`
    : `/applications/${applicationId}`;

  return (
    <PageContainer className="flex flex-col items-center pt-8 pb-12 lg:pt-16 lg:pb-18">
      {status === 404 || status === 403 ? (
        <AccessMessage
          icon="info"
          title={
            <>
              이 계정에서는 신청을
              <br />
              확인할 수 없어요
            </>
          }
          description="신청을 받은 선배 계정으로 로그인해 주세요."
        >
          <div className="flex flex-col gap-6">
            <Link
              to="/login"
              search={{
                redirect: redirectPath,
                reason: "wrong-account",
                switchAccount: true,
                role: "mentor",
              }}
              className={action()}
            >
              다른 계정으로 로그인
            </Link>
            <Link to="/applications" className={action({ variant: "secondary" })}>
              받은 신청 목록
            </Link>
          </div>
        </AccessMessage>
      ) : status === 410 || status === 400 ? (
        <AccessMessage
          icon="info"
          title={
            <>
              신청 내용을
              <br />
              확인할 수 없어요
            </>
          }
          description="받은 신청 목록에서 확인해 주세요."
        >
          <Link to="/applications" className={action()}>
            받은 신청 목록
          </Link>
        </AccessMessage>
      ) : (
        // 서버 장애 · 네트워크. 시안이 없다
        <div className="flex w-full flex-col gap-6 lg:w-140">
          <p role="alert" className="text-body text-ink-soft">
            신청을 불러오지 못했어요.
          </p>
          <Link to="/applications" className={cn(action(), "w-full lg:w-60")}>
            목록으로
          </Link>
        </div>
      )}
    </PageContainer>
  );
}

function SentErrorDialog() {
  const navigate = useNavigate();

  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => {
        if (!open) void navigate({ to: "/applications" });
      }}
      title="보낸 신청 내용"
      className="lg:h-auto lg:w-150"
      actions={
        <Link to="/applications" className={cn(action(), "w-full lg:w-60")}>
          목록으로
        </Link>
      }
    >
      <p className="text-body text-ink-soft">
        신청을 불러오지 못했어요.
      </p>
    </ResponsiveDialog>
  );
}
