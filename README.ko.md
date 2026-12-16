# wp-typia

**블록 속성 이름 하나를 바꿨는데, 작년에 작성한 글은 여전히 안전할까요?**

숨겨 둔 공지가 다시 보이거나 저장한 숫자가 기본값으로 바뀔 수 있습니다. 에디터에 오류가 표시되지 않아도 생기는 문제입니다.

wp-typia는 TypeScript 타입 하나에서 현재 블록의 WordPress 메타데이터와 검증 코드를 생성합니다. 속성이 바뀌면 이전 버전별로 `deprecated` 항목과 마이그레이션 규칙, 테스트를 만들어 배포 전에 저장값을 확인할 수 있게 해 줍니다.

[WordPress Playground에서 체험하기](https://playground.wordpress.net/?blueprint-url=https://imjlk.github.io/wp-typia/playground/migration.json) · [실행 예제 6개](https://imjlk.github.io/wp-typia/guides/playground/) · [예제 소스와 저장 전후 글](https://github.com/imjlk/wp-typia-examples/blob/main/README.ko.md) · [wp-env 테스트 결과](https://imjlk.github.io/wp-typia/reference/compatibility/#migration-test-results) · [English](README.md) · [호환성 표](https://imjlk.github.io/wp-typia/reference/compatibility/)

## 다른 문단의 오타만 고쳐도 공지는 계속 숨겨져 있을까요?

| 바뀐 부분                                  | 저장 후 다시 열어 확인할 값                             |
| ------------------------------------------ | ------------------------------------------------------- |
| `isVisible`의 이름을 `show`로 변경         | 새 블록의 기본값이 `true`여도 기존 공지는 `show: false` |
| `schemaVersion`을 숫자에서 문자열로 변경   | HTML이 같아도 블록 주석에 기본값 `"1"` 대신 `"7"`       |
| v1과 v2에서 각각 다른 이름으로 저장한 속성 | 두 버전의 글이 각각 v3로 바로 변환되고 숨김 상태 유지   |

[Playground에서 숫자 변환 예제 열기](https://playground.wordpress.net/?blueprint-url=https://imjlk.github.io/wp-typia/playground/type.json) → 블록 밖에 문단 추가 → 임시 저장 → 새로고침 → **코드 편집기**에서 `"schemaVersion":"7"`을 찾아보세요. [저장 전후 비교 가이드](https://imjlk.github.io/wp-typia/guides/check-saved-posts/)에는 이전 버전을 식별하지 못할 때의 결과도 있습니다.

## 저장된 글에서 속성 이름 바꾸기

`--with-migration-ui`로 만든 프로젝트에는 처음부터 v1 스냅샷이 있습니다. v2에서 `isVisible`을 `show`로 바꾸고 생성된 테스트가 기존 값 `false`를 검사하는지 확인하세요.

![속성 이름을 바꾸고 v1의 false가 v2에서도 유지되는지 확인하는 과정](apps/docs/public/migration-release.gif)

직접 실행하려면 Node.js 24 이상과 npm 10 이상이 필요합니다. 아래 `migration:release` 명령은 `wp-typia` 0.30.0 이상으로 생성한 프로젝트에서 사용할 수 있습니다.

```bash
npx wp-typia create my-block --template basic --with-migration-ui --package-manager npm --yes
cd my-block
# src/types.ts, src/edit.tsx, src/save.tsx에서 isVisible을 show로 바꿉니다.
npm run migration:release -- --migration-version v2
npm run migration:doctor
npm run migration:verify
npm run migration:fuzz -- --iterations 25 --seed 1
npm run check:code
npm run build
```

릴리스 명령은 v2 스냅샷을 저장하고 이전 버전별 규칙과 테스트 데이터를 만든 뒤 검증합니다. 기존 글의 값이 사라진다는 경고가 있으면 `renameMap`과 `transforms`를 확인하세요.

CLI 0.33.0 이상으로 만든 프로젝트에서는 `npm run migration:verify -- --deprecations --strict`로 생성된 마이그레이션 함수까지 실행합니다. 삭제에 동의한 기록이나 테스트 기대값이 빠졌으면 검사가 중단됩니다. [값을 삭제하기 전에 확인할 내용](https://imjlk.github.io/wp-typia/guides/migrations/#require-a-decision-for-every-removed-value)을 검토하세요. 실제 HTML은 WordPress에서 예전 글의 본문을 수정하고 저장한 뒤 다시 열어 확인하세요.

CLI 0.34부터는 숫자를 제약 없는 문자열로 바꾸면 변환 규칙과 기대값을 함께 생성합니다. 아이콘 크기 `"large"`를 몇 픽셀로 옮길지는 블록 개발자가 정합니다. 예전 글에서 `"large"`가 28픽셀이었다면 `"large" → 28`을 테스트에 남기세요. 그래야 타입 검사를 통과하는 기본값 `20`으로 크기가 바뀌어도 알아낼 수 있습니다. [변환표와 테스트 예시](https://imjlk.github.io/wp-typia/guides/migrations/#convert-changed-types-with-declarative-conversions)를 참고하고 `migration:*` 스크립트에 고정된 CLI 버전도 확인하세요.

0.31.0부터는 이름과 마크업이 같아도 블록 주석에 저장한 숫자, 문자열, 불리언의 타입으로 이전 버전 하나를 구분할 수 있으면 에디터가 해당 규칙을 실행합니다. 예를 들어 v1의 숫자 `7`을 v2에서 문자열 `"7"`로 바꾸는 경우입니다. 기본값이 생략됐거나 같은 타입을 쓰는 이전 버전이 여럿이면 타입만으로는 판단하지 않습니다. [마이그레이션 튜토리얼](https://imjlk.github.io/wp-typia/tutorials/migration-tutorial/)과 [자주 묻는 질문](https://imjlk.github.io/wp-typia/guides/migration-faq/)에서 확인하세요.

## 명세에서 배너 블록 만들기

`npm view wp-typia version`으로 배포 버전을 확인하세요. 아직 0.33.0 미만이라면 [소스에서 미리 실행하는 방법](https://imjlk.github.io/wp-typia/reference/cli/#check-command-availability)을 사용하세요.

CLI 0.33.0부터 [배너 명세 예제](examples/promo-banner.block.spec.json)를 저장하고 다음 명령을 실행하면 제목, 설명, 버튼 문구, 링크, 배경색을 갖춘 정적 블록이 생성됩니다.

```bash
wp-typia create --from-spec promo-banner.block.spec.json --with-migration-ui --yes
cd promo-banner
npm run preview
```

첫 스냅샷에 명세의 필드와 저장 HTML이 포함됩니다. 생성 후에는 `src/types.ts`, `src/edit.tsx`, `src/save.tsx`를 수정하세요. [명세와 지원하는 입력 방식](https://imjlk.github.io/wp-typia/guides/templates/#start-from-a-block-spec)에서 자세한 내용을 확인할 수 있습니다.

## 에이전트로 배너 블록 만들기

[로컬 MCP 서버 설정](https://imjlk.github.io/wp-typia/reference/mcp-tools/)에 따라 `wp-typia mcp serve --root /절대/경로/plugins`를 연결합니다. 프로젝트 스크립트가 내 계정으로 실행되므로 신뢰하는 폴더를 지정하세요.

> 제목이 ‘여름 할인’, 버튼이 ‘상품 보기’인 배너를 만들고 싶어요. 먼저 필드와 기본값을 보여 주세요. 확인 후 빌드하고 Playground에서 열 수 있는 파일을 만들어 주세요.

기존 블록을 바꾸는 경우에는 예전에 저장한 글의 어떤 값을 유지할지 먼저 확인하세요. 미리보기 링크에 코드 전체를 포함하는 옵션은 공유 범위를 확인한 뒤 사용합니다.

`--format json`으로 실행한 명령이 실패하면 `error.userMessage`에서 원인을, `error.nextAction`에서 다음 조치를 확인하세요. 자동화에서는 `error.code`로 오류를 구분합니다.

## 평소에는 속성을 한 곳에서 관리하기

기본 블록의 `src/types.ts`에서 타입과 기본값, 최대 길이 같은 조건을 정의하고 `npm run sync`를 실행합니다.

- `block.json`은 WordPress가 읽는 속성 타입과 기본값을 담습니다.
- `typia.manifest.json`에는 글자 수 제한처럼 더 구체적인 조건도 남습니다.
- `typia-validator.php`로 PHP에서 입력값을 검증할 수 있습니다.

속성을 읽는 에디터 컴포넌트와 PHP 코드는 직접 수정하세요. CI에서는 `npm run sync -- --check`로 생성물이 최신인지 확인합니다. 예전 글의 값이 유지되는지는 별도로 마이그레이션 테스트와 에디터에서 확인합니다.

## 내 블록 미리보기와 설치

생성한 프로젝트의 `package.json`에 `preview`와 `plugin-zip`이 있으면 Docker 없이 확인할 수 있습니다.

1. `npm run preview`로 Playground를 실행하고 화면에 표시된 주소에서 새 글에 블록을 추가합니다. 확인 후 Ctrl+C로 종료합니다.
2. `npm run plugin-zip`으로 다시 빌드해 프로젝트 폴더에 ZIP 파일을 만듭니다.
3. 테스트 사이트의 **플러그인 → 새 플러그인 추가 → 플러그인 업로드**에서 ZIP 파일을 선택한 뒤 설치하고 활성화합니다.

다른 사람에게 블록을 보여주려면 `npm run preview:share`로 [Playground 미리보기 ZIP](https://imjlk.github.io/wp-typia/guides/playground/#share-your-own-block)을 만드세요. 자동 업로드는 없습니다. 파일을 보내기 전에 플러그인 ZIP에 민감한 정보가 없는지 확인하세요.

## Create Block으로 새 블록 만들기

`wp-typia` 0.31.0부터는 WordPress 공식 생성기에서 같은 npm 패키지를 외부 템플릿으로 쓸 수 있습니다.

```bash
npx @wordpress/create-block@5.3.0 typed-notice --template wp-typia
cd typed-notice
npm run migration:doctor
```

첫 빌드에서 `src/migrations/versions/v1`에 원본을 저장합니다. 공지 블록의 **Show on site**를 끄고 초안을 저장한 뒤, 생성한 README를 따라 `isVisible`을 `show`로 바꿔 보세요. 기존 글을 다시 저장해도 공지가 숨겨져 있어야 합니다. [생성기별 사용법](https://imjlk.github.io/wp-typia/guides/create-block/)에서 대시보드가 포함된 구성과 비교할 수 있습니다.

## 기존 프로젝트에 도입하기

`@wordpress/create-block`으로 만든 플러그인이라면 루트에서 먼저 변경 계획을 확인하세요.

```bash
npx wp-typia init
npx wp-typia init --apply
npm install
npm run sync
npx wp-typia doctor
```

`src/<slug>/block.json`의 속성을 바탕으로 타입을 만들고 기존 PHP 등록 코드와 편집 컴포넌트를 유지합니다. 이후에는 `types.ts`를 수정하고 `npm run sync`로 생성물을 갱신하세요. 이 경로는 아직 `migrate init`이 자동으로 인식하지 못합니다.

## 예전 버전으로 생성한 프로젝트 점검하기

0.30.0 이하로 만든 기본 블록은 예전 글을 다시 저장하기 전에 [폭 설정 복구 가이드](https://imjlk.github.io/wp-typia/guides/recover-block-width/)를 확인하세요. `alignwide` 클래스가 남아 있어도 블록 주석에서 `"align":"wide"`가 사라질 수 있습니다. 본문 정렬을 나타내는 `alignment`는 별도 속성입니다.

```bash
npx --yes wp-typia@0.30.1 migrate doctor --all --format text
```

`NOTE Supports`가 뜨면 표시된 스냅샷과 당시의 `src/index.tsx`를 비교해 실제 제공했던 폭만 복원하세요. `package.json`의 `migration:*` 스크립트가 0.30.0에 고정돼 있다면 버전도 확인하세요. 이미 저장한 글은 이전 리비전에서 원래 폭을 확인한 뒤 편집기에서 복구해야 합니다.

구형 규칙과 테스트는 최신 CLI로 점검할 수 있습니다. 두 명령 모두 파일을 변경하지 않습니다.

```bash
npx wp-typia@latest migrate doctor --all --format text
npx wp-typia@latest migrate upgrade-rules --all --format text
```

`NOTE Fixture assertions`는 테스트에서 확인하지 않은 값을 알려 줍니다. 예를 들어 `size: 3`만 검사하면 숫자 `2`가 엉뚱한 문자열로 바뀌어도 통과할 수 있습니다. 기존 검사는 보존하고, 같은 사례에 `input.schemaVersion`이 숫자 `2`일 때 `expected.schemaVersion`이 문자열 `"2"`라는 검사를 추가하세요. 두 값을 담은 별도 사례를 만들어도 됩니다. [수정안 검토 및 적용 방법](https://imjlk.github.io/wp-typia/guides/migrations/#upgrade-older-rules-and-fixtures)

## 기존 WordPress 린트는 어디까지 대체하나요?

`npm run check:code`는 생성물 동기화와 타입 검사를 실행하고 플러그인의 텍스트 도메인 오류, 복수형 번역의 누락된 자리표시자, 편집기에서의 전역 DOM 접근 등을 잡습니다. WordPress ESLint 플러그인 29.0의 자체 규칙 36개를 모두 구현했고 일반 블록 파일에는 권장 규칙 20개를 적용합니다. Jest나 Vitest를 쓰면 테스트 전용 규칙을 선택해 `test.only`가 남아 있는지도 검사할 수 있습니다.

린트 플러그인 0.8.x부터는 글을 바꿔도 이전 제목이 남을 수 있는 `useSelect`·`useSuspenseSelect` 의존성 누락, 키보드로 조작할 수 없는 클릭 요소, 함수와 맞지 않는 JSDoc 매개변수도 찾습니다.

`@wordpress/eslint-plugin` 29.0의 `src/edit.tsx` 권장 규칙 132개 중 123개를 ttsc에서 실행합니다. 이 중 8개는 옵션에 차이가 있고 배열 콜백의 반환값과 중복 import 검사는 일부 경우만 지원합니다. 나머지는 포매터가 1개를 처리하고 미사용 변수 등 8개는 별도 검사가 필요합니다.

다음 CLI 버전으로 업데이트한 뒤에는 의존성을 설치한 신뢰할 수 있는 프로젝트에서 `npx wp-typia@latest doctor --probe-lint --workspace-only`를 실행해 보세요. 임시 파일에 잘못된 번역 도메인, `useSelect` 의존성 누락, 키보드로 조작할 수 없는 클릭 요소를 넣고 설치된 린터가 세 가지를 모두 잡는지 확인합니다. [파일별 적용 범위와 기존 프로젝트 업데이트](https://imjlk.github.io/wp-typia/guides/wordpress-lint/)

- [create-block과 비교 및 도입 예제](https://imjlk.github.io/wp-typia/guides/create-block/)
- [템플릿별 기능 비교](https://imjlk.github.io/wp-typia/guides/templates/)
- [업그레이드 안내](UPGRADE.md) · [라이선스](LICENSE) · [기여 방법](CONTRIBUTING.md)
