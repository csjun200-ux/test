# 브라우저 확장 프로그램 모음

안드로이드 Vivaldi에서 쓰는 커스텀 Manifest V3 확장 프로그램 두 가지입니다.
(이 폴더는 저장소 루트의 `index.html` 계산기 페이지와는 별개입니다.)

## 1. 제스처 내비 (`my-gesture`) v1.1.0

- 폴더: [`my-gesture/`](my-gesture/)
- 설치 파일: [`my-gesture/my-gesture-v1.1.0.zip`](my-gesture/my-gesture-v1.1.0.zip)
- 확장 ID(고정): `blkmkocbnkpbdkckgcfilidfoofnnhep`
- 한 줄 소개: 손가락으로 화면에 바로 그어 뒤로·앞으로·새로고침·맨 위/아래·탭 닫기/새 탭/닫은 탭 다시 열기/탭 전환·영상 재생/일시정지·링크 열기·**특정 웹페이지 열기**를 실행하는 제스처 확장. 팝업 맨 위의 큰 버튼으로 현재 탭 재생/일시정지도 한 번에.
- 문서: [`my-gesture/README.md`](my-gesture/README.md) (기능, 기본 제스처 표, 설정, 권한 정리)

### v1.1.0 변경 사항

- **특정 웹페이지 열기(`open_url`)**: 제스처마다 열 주소와 열기 방식(새 탭 바로 보기 · 새 탭 백그라운드 · 현재 탭)을 따로 지정. `m.youtube.com`처럼 도메인만 적어도 `https://` 자동 보정, `javascript:`·`data:` 등은 차단. 그리는 중 HUD에 `m.youtube.com 열기`처럼 도메인 표시. v1.0.0 저장 매핑은 그대로 유지(자동 마이그레이션).
- **팝업 원탭 재생/일시정지 버튼**: 확장 아이콘 팝업 맨 위에 **현재 탭 재생/일시정지 (음소거 해제)** 큰 터치 버튼 추가. 기존 `RL`(`→←`) 제스처와 같은 동작(음소거 해제 → 일시정지 → 재생).

### 기본 제스처 요약

| 방향 | 동작 | 바로 긋기 |
|---|---|---|
| ← (`L`) | 뒤로 가기 | 가능 |
| → (`R`) | 앞으로 가기 | 가능 |
| ←→ (`LR`) | 새로고침 | 가능 |
| →↓ (`RD`) | 현재 탭 닫기 | 가능 |
| ←↓ (`LD`) | 닫은 탭 다시 열기 | 가능 |
| →↑ (`RU`) | 다음 탭 | 가능 |
| ←↑ (`LU`) | 이전 탭 | 가능 |
| →← (`RL`) | 영상 재생/일시정지 (음소거면 해제 먼저) | 가능 |
| ↑ (`U`) / ↓ (`D`) | 맨 위로 / 맨 아래로 | 페이지 끝에서 또는 길게 누르고 |
| ↓↑ (`DU`) | 새 탭 열기 | 길게 누르고 |
| ↑→ (`UR`) | 링크 열기 (링크 위에서) | 길게 누르고 |

> **특정 웹페이지 열기(`open_url`)** 는 기본 매핑에 들어 있지 않습니다. 설정 → 5. 제스처 매핑에서 원하는 제스처의 동작을 ‘웹페이지 · 특정 웹페이지 열기’로 고르고 주소를 입력하면 그 줄 아래에 주소 입력창과 열기 방식 선택이 나타납니다. 예: `↓→` 유튜브, `↑←` 네이버.

## 2. 현재 탭 재생/일시정지 (`play-pause-current-tab`) v1.1.0

- 폴더: [`play-pause-current-tab/`](play-pause-current-tab/)
- 설치 파일: [`play-pause-current-tab/play-pause-current-tab-v1.1.0.zip`](play-pause-current-tab/play-pause-current-tab-v1.1.0.zip)
- 한 줄 소개: 아이콘을 한 번 누르면 현재 탭의 영상·음악을 **음소거 해제 → 일시정지 → 재생** 순으로 제어하는 초간단 확장 (팝업 없음, 모든 사이트 대상).
- 문서: [`play-pause-current-tab/README.md`](play-pause-current-tab/README.md)

## 설치 방법 (안드로이드 Vivaldi)

1. 위 설치 파일(zip)을 내려받아 휴대폰에 저장합니다.
2. Vivaldi 주소창에 `vivaldi://extensions` 입력 → **개발자 모드** 켜기.
3. Vivaldi를 **분할 화면**으로 열고, 파일 관리자에서 zip을 확장 페이지 위로 **끌어다 놓기**.
4. 목록에 확장이 나타나면 완료. 이미 열려 있던 탭은 새로고침하면 적용됩니다.

> Vivaldi 안드로이드는 zip 확장을 앱 캐시에 풀어 두기 때문에 저장 공간 정리로 캐시가 지워지면 목록에서 사라질 수 있습니다.
> 그때는 같은 zip을 다시 올리면 됩니다. `my-gesture`는 `manifest.json`에 공개키(`key`)가 고정되어 있어 같은 확장 ID로 복원되고 설정도 유지됩니다.

## 다운로드 주소

- `my-gesture-v1.1.0.zip` (최신) — https://github.com/csjun200-ux/test/raw/main/extensions/my-gesture/my-gesture-v1.1.0.zip
- `my-gesture-v1.0.0.zip` (이전 버전) — https://github.com/csjun200-ux/test/raw/main/extensions/my-gesture/my-gesture-v1.0.0.zip
- `play-pause-current-tab-v1.1.0.zip` — https://github.com/csjun200-ux/test/raw/main/extensions/play-pause-current-tab/play-pause-current-tab-v1.1.0.zip

> v1.1.0부터는 **제스처 내비만** 설치하면 팝업 재생/일시정지 버튼과 `RL` 제스처로 영상 제어가 됩니다. 별도 `play-pause-current-tab` 확장은 필요 없습니다.

## 폴더 구조

```
extensions/
├── README.md
├── my-gesture/                     제스처 내비 v1.1.0
│   ├── manifest.json
│   ├── README.md
│   ├── my-gesture-v1.1.0.zip
│   ├── my-gesture-v1.0.0.zip       (이전 버전)
│   ├── icons/  (icon16/48/128.png)
│   ├── src/    (shared.js, content.js, background.js, popup.*, options.*)
│   └── tools/  (make_icons.py)
└── play-pause-current-tab/         현재 탭 재생/일시정지 v1.1.0
    ├── manifest.json
    ├── background.js
    ├── README.md
    ├── icon16/48/128.png
    └── play-pause-current-tab-v1.1.0.zip
```
