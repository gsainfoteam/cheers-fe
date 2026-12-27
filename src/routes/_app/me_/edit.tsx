import { useState } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { FormProvider, useForm } from "react-hook-form";
import { z } from "zod";
import {
  isApiError,
  studentDepartmentsQuery,
  studentInterestsQuery,
  useSubmitGraduatedInfo,
  useSubmitStudentInfo,
  userInfoQuery,
  type GraduatedProfile,
  type UserInfo,
} from "@/api";
import { PageContainer } from "@/components/layout/page-container";
import { action } from "@/components/ui/action";
import { Field } from "@/components/ui/field";
import {
  MentorContactFields,
  MentorExtraFields,
  MentorWorkFields,
} from "@/features/profile/mentor-fields";
import {
  mentorEditDefaults,
  mentorEditSchema,
} from "@/features/profile/mentor-form";
import {
  StudentActivitiesField,
  StudentAttachmentsField,
  StudentContactFields,
  StudentIdentityFields,
  StudentInterestsField,
} from "@/features/profile/student-fields";
import {
  activitiesOf,
  attachmentRequestsOf,
  studentEditDefaults,
  studentEditSchema,
} from "@/features/profile/student-form";
import {
  companyRequestOf,
  contactRequestFrom,
  departmentRequestOf,
  normalizeLink,
} from "@/lib/profile-form";
import { track } from "@/lib/analytics";
import { useSession } from "@/lib/session";
import { useIsMounted } from "@/lib/use-is-mounted";
import { cn } from "@/lib/utils";

/**
 * 정보 수정. 학생은 피그마 `Cheers / 정보 수정 · 학생`(338:7849 / 338:7637),
 * 선배는 `Cheers / 정보 수정 · 선배`(338:8984 / 338:8754).
 *
 * **한 장짜리 화면이라 마이페이지 레이아웃 밖에 선다** — `me_` 의 밑줄이
 * `me.tsx` 를 쓰지 않겠다는 표시다. 주소는 `/me/edit` 그대로다.
 *
 * **폼 본체는 가입 화면과 같다**(이슈 #10) — 스키마와 칸 묶음이
 * `features/profile/` 에 있고, 이 파일은 둘을 늘어놓고 저장만 한다.
 *
 * **전체 교체 방식이다.** 폼을 지금 내 정보로 채우고 전부 보낸다. 이름 ·
 * 닉네임은 가입 뒤로 바뀌지 않아(명세: 보내도 무시) 폼 밖의 읽기 전용 칸이다.
 */
const searchSchema = z.object({
  // 신청 화면에서만 온 복귀 지점이다. 임의 URL 대신 식별자만 받는다.
  mentorId: z.string().min(1).optional(),
});

type EditSearch = z.infer<typeof searchSchema>;
type StudentEditValues = z.infer<typeof studentEditSchema>;
type MentorEditValues = z.infer<typeof mentorEditSchema>;

export const Route = createFileRoute("/_app/me_/edit")({
  validateSearch: (search: Record<string, unknown>): EditSearch => {
    const parsed = searchSchema.safeParse(search);
    return parsed.success ? parsed.data : {};
  },
  // 학생은 학과 · 관심 분야 목록이 있어야 칸을 그린다. 선배는 더 받을 게 없다
  loader: async ({ context }) => {
    const me = await context.queryClient.ensureQueryData(userInfoQuery());
    if (me.type === "student") {
      await Promise.all([
        context.queryClient.ensureQueryData(studentDepartmentsQuery()),
        context.queryClient.ensureQueryData(studentInterestsQuery()),
      ]);
    }
  },
  component: RouteComponent,
});

function RouteComponent() {
  const { role } = useSession();
  const { mentorId } = Route.useSearch();
  const { data: me } = useSuspenseQuery(userInfoQuery());
  const profile = me.graduated?.profile;

  return (
    <PageContainer className="flex flex-col items-center pt-8 pb-12 lg:pt-16 lg:pb-18">
      {/* 피그마 `Task workspace` — 1216 = 352 + 64 + 800 */}
      <div className="flex w-full flex-col gap-7 lg:w-304 lg:flex-row lg:items-start lg:gap-16">
        {/* 피그마 `Task introduction` — 가입 단계 인디케이터가 없다. 링크와 제목 사이 모바일 28 / 데스크톱 40 */}
        <div className="flex flex-col gap-7 lg:w-88 lg:shrink-0 lg:gap-10 lg:pt-4">
          {/* Label/Medium 14 보조색 */}
          {mentorId ? (
            <Link
              to="/mentors/$mentorId/apply"
              params={{ mentorId }}
              className="text-label text-ink-soft self-start"
            >
              ← 커피챗 신청
            </Link>
          ) : (
            <Link to="/me" className="text-label text-ink-soft self-start">
              ← 마이페이지
            </Link>
          )}
          <h1 className="text-task-title text-ink">내 정보 수정</h1>
        </div>

        {role === "mentor" && profile ? (
          <MentorEditForm me={me} profile={profile} mentorId={mentorId} />
        ) : role === "student" ? (
          <StudentEditForm me={me} mentorId={mentorId} />
        ) : (
          // 가드를 지나 여기 왔는데 선배 프로필이 없으면 서버 쪽 사고다
          <p role="alert" className="text-body text-ink-soft">
            프로필을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.
          </p>
        )}
      </div>
    </PageContainer>
  );
}

/** 피그마 `Content` — 카드 껍데기는 데스크톱에만 있다 */
const FORM_CARD =
  "lg:border-line lg:bg-surface lg:shadow-work flex flex-col gap-7 lg:w-200 lg:shrink-0 lg:rounded-lg lg:border lg:p-10";

/* ───────────────── 학생 ───────────────── */

function StudentEditForm({
  me,
  mentorId,
}: {
  me: UserInfo;
  mentorId?: string;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: departments } = useSuspenseQuery(studentDepartmentsQuery());
  const { data: interests } = useSuspenseQuery(studentInterestsQuery());
  const submit = useSubmitStudentInfo();
  const mounted = useIsMounted();
  /** 첨부를 올리는 중. 끝나기 전에 저장하면 그 파일이 빠진다 */
  const [uploading, setUploading] = useState(false);

  /** 저장된 파일의 presigned URL 이 만료됐을 수 있어 누를 때 내 정보를 다시 받는다 */
  const refreshAttachments = async () =>
    (
      await queryClient.fetchQuery({
        ...userInfoQuery(),
        // presigned URL 의 수명을 모르므로 1분이 지났으면 새로 받는다
        staleTime: 60_000,
      })
    ).student?.profile?.attachments ?? [];

  const form = useForm({
    resolver: zodResolver(studentEditSchema),
    mode: "all",
    defaultValues: studentEditDefaults(me),
  });

  const leave = () => {
    if (mentorId) {
      void navigate({ to: "/mentors/$mentorId/apply", params: { mentorId } });
      return;
    }
    void navigate({ to: "/me" });
  };

  const saveValues = async (values: StudentEditValues) => {
    try {
      await submit.mutateAsync({
        department_id: values.departmentId,
        interests: values.interests,
        activities: activitiesOf(values.activities),
        // 전체 교체다. 화면의 목록(예전 링크 첨부 포함)이 곧 저장될 목록이다
        attachments: attachmentRequestsOf(values.attachments),
        // 끈 채널의 값은 보내지 않는다(`contactRequestFrom`)
        contact: contactRequestFrom(values.contact),
      });
    } catch {
      // 오류 문구는 `submit.error` 가 그린다
      return;
    }
    // 가입 완료가 아니라 응답에 토큰이 없다. `keys.user` 무효화는 훅이 한다.
    // 저장 중에 화면을 떠났어도 저장은 됐으니 센다
    track("Profile Updated", { user_type: "student" });
    if (mounted.current) leave();
  };

  const save = form.handleSubmit((values) => void saveValues(values));

  return (
    <FormProvider {...form}>
      <form noValidate className={FORM_CARD} onSubmit={save}>
        {/*
         * 이름은 첫 저장 뒤로 바뀌지 않는다(명세: 보내도 무시). 시안도 ReadOnly
         * 칸 + 도움말이다(동기화 가이드 05장 5.3.1). 가입 화면 문구(`가입 후
         * 변경할 수 없어요.`)와 조금 다른데, 각 시안대로 둔다(D5-9)
         */}
        <StudentIdentityFields
          nameLocked
          nameHint="가입 후에는 변경할 수 없어요."
          departments={departments}
        />

        {/* 시안의 첫 구분선은 이름 · 학과 아래다. 관심 분야 ~ 첨부 사이에는 없다 */}
        <div className="bg-line h-px" />

        {/*
         * 시안 주석 "수정 가능한 요소들 수정 ui는 가입 단계에서와 동일" — 설명
         * 줄과 간격(12)이 가입 화면과 같고, 연필은 학생이 넣은 칩에만 붙는다
         * (05장 5.3.2, D5-7)
         */}
        <StudentInterestsField options={interests} description="하나 이상 선택해 주세요." />
        <StudentActivitiesField />
        <StudentAttachmentsField onBusyChange={setUploading} refresh={refreshAttachments} />

        <div className="bg-line h-px" />

        <StudentContactFields />

        <SaveError error={submit.error} />
        <SaveActions
          busy={submit.isPending}
          disabled={!form.formState.isValid || uploading}
          mentorId={mentorId}
        />
      </form>
    </FormProvider>
  );
}

/* ───────────────── 선배 ───────────────── */

function MentorEditForm({
  me,
  profile,
  mentorId,
}: {
  me: UserInfo;
  profile: GraduatedProfile;
  mentorId?: string;
}) {
  const navigate = useNavigate();
  const submit = useSubmitGraduatedInfo();
  const mounted = useIsMounted();

  const form = useForm({
    resolver: zodResolver(mentorEditSchema),
    mode: "all",
    defaultValues: mentorEditDefaults(me, profile),
  });

  const leave = () => {
    if (mentorId) {
      void navigate({ to: "/mentors/$mentorId/apply", params: { mentorId } });
      return;
    }
    void navigate({ to: "/me" });
  };

  const saveValues = async (values: MentorEditValues) => {
    try {
      await submit.mutateAsync({
        ...companyRequestOf(values.company, values.company_id),
        ...departmentRequestOf(values.department),
        job: values.job,
        hashtags: values.hashtags,
        // 시안은 LinkedIn 칸 하나, 명세는 배열(최대 5)이다. 두 번째 링크부터는
        // 이 화면이 보여주지 않으므로 보내지 않는다 — 전체 교체라 지워진다
        links: values.linkedin ? [normalizeLink(values.linkedin)] : [],
        // 끈 채널의 값은 보내지 않는다 — 공유에도 쓰이는 값이다(동기화 가이드 D3-3)
        contact: contactRequestFrom(values.contact),
      });
    } catch {
      // 오류 문구는 `submit.error` 가 그린다
      return;
    }
    track("Profile Updated", { user_type: "graduated" });
    if (mounted.current) leave();
  };

  const save = form.handleSubmit((values) => void saveValues(values));

  return (
    <FormProvider {...form}>
      <form noValidate className={FORM_CARD} onSubmit={save}>
        {/* 이름 · 닉네임 — 가입 뒤로는 바꿀 수 없다(명세: 보내도 무시) */}
        <div className="flex flex-col gap-7 lg:flex-row lg:items-start lg:gap-6">
          <Field
            label="이름"
            value={me.name ?? ""}
            placeholder="등록하지 않음"
            readOnly
            hint="가입 후에는 변경할 수 없어요."
            className="lg:w-87"
          />
          <Field
            label="닉네임"
            value={profile.nickname}
            readOnly
            hint="가입 후에는 변경할 수 없어요."
            className="lg:w-87"
          />
        </div>

        <div className="bg-line h-px" />

        {/* 시안은 그냥 입력 칸이지만 가입과 같은 검색 칸 · 칩 입력을 쓴다(머리말) */}
        <MentorWorkFields />
        <MentorExtraFields linkedinPlaceholder="https://www.linkedin.com/in/…" />

        <div className="bg-line h-px" />

        <MentorContactFields variant="edit" />

        <SaveError error={submit.error} />
        <SaveActions
          busy={submit.isPending}
          disabled={!form.formState.isValid}
          mentorId={mentorId}
        />
      </form>
    </FormProvider>
  );
}

/* ───────────────── 공통 ───────────────── */

/** 피그마 `Save changes` — 위 8, `취소` 모바일 105 / 데스크톱 120 + `변경 내용 저장` 나머지 / 240 */
function SaveActions({
  busy,
  disabled,
  mentorId,
}: {
  busy: boolean;
  disabled: boolean;
  mentorId?: string;
}) {
  return (
    <div className="flex justify-end gap-3 pt-2">
      {mentorId ? (
        <Link
          to="/mentors/$mentorId/apply"
          params={{ mentorId }}
          className={cn(action({ variant: "secondary" }), "w-26.25 lg:w-30")}
        >
          취소
        </Link>
      ) : (
        <Link
          to="/me"
          className={cn(action({ variant: "secondary" }), "w-26.25 lg:w-30")}
        >
          취소
        </Link>
      )}
      <button
        type="submit"
        disabled={disabled || busy}
        className={cn(action(), "flex-1 lg:w-60 lg:flex-none")}
      >
        {busy ? "저장 중…" : "변경 내용 저장"}
      </button>
    </div>
  );
}

function SaveError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-body-sm text-danger">
      {describeSaveError(error)}
    </p>
  );
}

function describeSaveError(error: unknown): string {
  if (!isApiError(error)) return "저장하지 못했습니다. 다시 시도해 주세요.";

  if (error.status === 400) return "입력한 내용을 다시 확인해 주세요.";
  if (error.status === 403) return "지금은 정보를 수정할 수 없어요.";
  return "저장하지 못했습니다. 다시 시도해 주세요.";
}
