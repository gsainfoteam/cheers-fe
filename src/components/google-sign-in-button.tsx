import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLogin } from "@/api";
import { isApiError } from "@/api";
import { track } from "@/lib/analytics";
import {
  GOOGLE_CLIENT_ID,
  loadGoogleIdentity,
  type GoogleAccountsId,
} from "@/lib/google-identity";
import { createNonce } from "@/lib/nonce";
import { toApiType } from "@/lib/role";
import type { Role } from "@/lib/session";

/*
 * 구글 로그인. `GoogleSignIn` 이 GIS 를 한 번 초기화하고, 그 안의
 * `GoogleSignInButton` 들이 버튼을 그린다.
 *
 * **둘로 나눈 이유.** 로그인 화면에 유형별(현업자·재학생) 버튼이 나란히
 * 있다. GIS 의 `initialize` 는 페이지 전역 설정이라 버튼마다 부르면 마지막
 * 호출의 콜백과 nonce 만 남는다 — 선배 카드의 버튼을 눌러도 학생 유형으로
 * 로그인된다. 그래서 초기화는 한 곳에서 한 번만 하고, 버튼마다
 * `renderButton({ state: role })` 를 달아 콜백에서 어느 버튼이었는지 가린다.
 */

type Props = {
  /** "다른 계정으로 로그인" — 자동 선택을 끈다 */
  switchAccount?: boolean;
  onSuccess?: () => void;
  /** 버튼이 눌린 순간(로그인 완료 전). 유형을 기억해 두는 데 쓴다 */
  onSelect?: (role: Role) => void;
  children: ReactNode;
};

type GoogleSignInContextValue = {
  /** `initialize` 를 마친 GIS. 다시 초기화하면 새 객체가 되어 버튼을 다시 그린다 */
  gis: { accounts: GoogleAccountsId } | null;
  setupError: string | null;
  /** 마지막으로 로그인을 시도한 버튼의 유형. 진행·오류 문구를 그 버튼 밑에만 띄운다 */
  attempt: Role | null;
  isPending: boolean;
  error: unknown;
  select: (role: Role) => void;
};

const GoogleSignInContext = createContext<GoogleSignInContextValue | null>(
  null
);

function isRole(value: unknown): value is Role {
  return value === "student" || value === "mentor";
}

export function GoogleSignIn({
  switchAccount,
  onSuccess,
  onSelect,
  children,
}: Props) {
  const login = useLogin();
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [gis, setGis] = useState<{ accounts: GoogleAccountsId } | null>(null);
  const [attempt, setAttempt] = useState<Role | null>(null);

  // 설정 누락은 렌더 중에 알 수 있다. effect 로 state 를 세울 이유가 없다
  const configError = GOOGLE_CLIENT_ID
    ? null
    : "VITE_GOOGLE_CLIENT_ID 가 비어 있습니다. .env 를 확인해 주세요";

  const onSuccessRef = useRef(onSuccess);
  const onSelectRef = useRef(onSelect);
  /** `state` 가 비어 오는 경우의 예비. 마지막으로 눌린 버튼 */
  const clickedRef = useRef<Role | null>(null);
  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  const select = useCallback((role: Role) => {
    clickedRef.current = role;
    onSelectRef.current?.(role);
  }, []);

  const { mutate } = login;

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;

    let cancelled = false;

    void (async () => {
      try {
        const accounts = await loadGoogleIdentity();
        // nonce 는 초기화 한 번에 하나. 콜백이 원문을 그대로 들고 쓴다
        const nonce = await createNonce();
        if (cancelled) return;

        accounts.initialize({
          client_id: GOOGLE_CLIENT_ID,
          nonce: nonce.hashed,
          auto_select: false,
          cancel_on_tap_outside: true,
          callback: ({ credential, state }) => {
            // 버튼을 거치지 않은 응답(원탭 등)은 유형을 알 수 없다. `prompt()`
            // 를 부르지 않으므로 오지 않지만, 엉뚱한 유형으로 보내지는 않는다
            const role = isRole(state) ? state : clickedRef.current;
            if (!role) return;

            setAttempt(role);
            const userType = toApiType(role);
            mutate(
              {
                provider: "google",
                type: userType,
                token: credential,
                nonce: nonce.raw,
              },
              {
                onSuccess: () => {
                  track("Login Succeeded", {
                    provider: "google",
                    user_type: userType,
                  });
                  onSuccessRef.current?.();
                },
                onError: (error) =>
                  track("Login Failed", {
                    provider: "google",
                    user_type: userType,
                    status: isApiError(error) ? error.status : undefined,
                  }),
              }
            );
          },
        });

        if (switchAccount) accounts.disableAutoSelect();
        setGis({ accounts });
      } catch (error) {
        if (!cancelled) setLoadError(error as Error);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [mutate, switchAccount]);

  const value = useMemo<GoogleSignInContextValue>(
    () => ({
      gis,
      setupError: configError ?? loadError?.message ?? null,
      attempt,
      isPending: login.isPending,
      error: login.error,
      select,
    }),
    [gis, configError, loadError, attempt, login.isPending, login.error, select]
  );

  return (
    <GoogleSignInContext.Provider value={value}>
      {children}
    </GoogleSignInContext.Provider>
  );
}

function useGoogleSignIn(): GoogleSignInContextValue {
  const value = useContext(GoogleSignInContext);
  if (!value) {
    throw new Error("GoogleSignInButton 은 GoogleSignIn 안에서 써야 합니다");
  }
  return value;
}

type ButtonProps = {
  /** 로그인 시 서버에 보낼 유형. 가입 중인 유저에게는 이 값이 진짜로 작용한다 */
  role: Role;
  /**
   * 구글 버튼의 문구. 평소 로그인은 `Google로 계속하기`(continue_with),
   * 알림톡 진입(343:9110)은 `Google로 로그인`(signin_with) 이다 — 이미 가입한
   * 선배에게 "계속" 은 맞지 않는다.
   *
   * 구글 계정에 로그인된 브라우저에서는 이 값과 상관없이 구글이
   * "○○○(으)로 로그인" 개인화 버튼을 그린다.
   */
  text?: "continue_with" | "signin_with";
};

/**
 * 구글 로그인 버튼. 구글(GIS)이 그린 버튼을 **그대로 보여준다.**
 *
 * 예전에는 피그마 `Cheers / Social`(332:6152) 시안 버튼 위에 구글 버튼을
 * `opacity: 0` 으로 덮고 `transform: scale()` 로 늘려 썼다. 처음 로그인할 때는
 * 됐지만, 한 번 로그인한 브라우저에서는 구글이 같은 자리에 **개인화 버튼**
 * ("○○○(으)로 로그인")을 그린다. 이 버튼은 팝업 없이 한 번에 토큰을 내주므로
 * 클릭재킹을 막으려고 iframe 이 실제로 보이는지 검사하고, 투명하거나 늘어난
 * iframe 의 클릭은 조용히 버린다. 그래서 재로그인 때 버튼을 눌러도 아무 일도
 * 일어나지 않았다(stg 에서 확인). localhost 에서는 개인화 버튼이 안 나와
 * 드러나지 않았다.
 *
 * 구글 버튼을 숨기거나 변형하면 같은 일이 다시 생긴다. 모양은
 * `renderButton` 옵션 안에서만 맞춘다.
 */

/** `renderButton` 의 `width` 상한. 데스크톱 시안(440)보다 좁아서 가운데 둔다 */
const GIS_MAX_WIDTH = 400;
/** `size: "large"` 구글 버튼의 높이. 그려지기 전에 자리를 잡아 둘 때 쓴다 */
const GIS_HEIGHT = 40;

export function GoogleSignInButton({ role, text = "continue_with" }: ButtonProps) {
  const { gis, setupError, attempt, isPending, error, select } =
    useGoogleSignIn();
  const box = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const [boxWidth, setBoxWidth] = useState(0);

  // 구글 버튼 폭은 숫자로만 줄 수 있다. 자리의 폭은 lg 경계에서도 바뀌고
  // 모바일 가로/세로 전환에서도 바뀌므로 관찰해 둔다
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setBoxWidth(el.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => {
      setBoxWidth(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // 폭이 바뀔 때만 다시 그린다. 데스크톱은 상한(400)에 걸려 창을 줄여도
  // 그대로이고, 모바일에서는 회전할 때 정도만 다시 그려진다
  const width = Math.min(GIS_MAX_WIDTH, Math.floor(boxWidth));

  useEffect(() => {
    const parent = container.current;
    if (!gis || !parent || width <= 0) return;

    // StrictMode 는 효과를 두 번 실행한다. 비우지 않으면 버튼이 두 개 생긴다
    parent.replaceChildren();
    gis.accounts.renderButton(parent, {
      type: "standard",
      theme: "outline",
      size: "large",
      text,
      // 시안의 rounded-lg 에 가장 가까운 모양
      shape: "rectangular",
      logo_alignment: "left",
      locale: "ko",
      width,
      // 콜백이 어느 버튼이었는지 알아보게 한다 — 파일 위 주석 참고
      state: role,
      click_listener: () => select(role),
    });
  }, [gis, width, text, role, select]);

  const mine = attempt === role;

  return (
    <div className="flex flex-col gap-3">
      <div ref={box} className="flex w-full justify-center">
        {/* 진짜 구글 버튼. 숨기거나 늘리지 않는다 — 위 주석 참고 */}
        <div ref={container} style={{ minHeight: GIS_HEIGHT }} />
      </div>

      {setupError ? (
        <p role="alert" className="text-body-sm text-danger">
          {setupError}
        </p>
      ) : null}
      {mine && isPending ? (
        <p className="text-body-sm text-ink-soft">로그인 중…</p>
      ) : null}
      {mine && error ? (
        <p role="alert" className="text-body-sm text-danger">
          {describe(error)}
        </p>
      ) : null}
    </div>
  );
}

function describe(error: unknown): string {
  if (!isApiError(error)) {
    return error instanceof Error ? error.message : "로그인에 실패했습니다";
  }
  // 백엔드는 구글 토큰 검증 실패도 401 로 준다 ("Invalid OAuth token").
  // 세션 만료가 아니므로 로그인 화면에 그대로 머물러야 한다
  if (error.status === 401)
    return "구글 인증에 실패했습니다. 다시 시도해 주세요";
  if (error.status === 400) return "로그인 요청이 올바르지 않습니다";
  return `로그인에 실패했습니다 (${error.status})`;
}
