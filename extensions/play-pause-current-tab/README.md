# 현재 탭 재생/일시정지 v1.1.0

아이콘을 한 번 누르면 **지금 보고 있는 탭의 영상·음악을 재생/일시정지**하는 간단한 Manifest V3 확장 프로그램입니다.
(팝업 없음 · 유튜브 뮤직 전용이 아님 · 모든 사이트의 `<video>`/`<audio>` 대상)

- 확장 이름: **현재 탭 재생/일시정지**
- 버전: `1.1.0`
- 설치 파일: `play-pause-current-tab-v1.1.0.zip`

## 동작 순서

버튼을 누를 때마다 현재 탭의 미디어 상태를 보고 다음 순서로 동작합니다.

1. **재생 중인데 음소거 상태** (또는 “탭하여 음소거 해제” 안내가 떠 있음) → **음소거 해제**
   - `<video>.muted = false`, 볼륨 0이면 100으로, `.ytp-unmute` 버튼 클릭, YouTube 내부 플레이어 `movie_player.unMute()` 호출
2. **소리가 나오며 재생 중** → **일시정지**
3. **멈춰 있음** → 음소거를 풀고 **재생** (화면에 보이는 가장 큰 영상 우선, 없으면 오디오)

- 열린 shadow DOM 안의 미디어와 iframe 안쪽 미디어도 찾습니다.
- 상위 프레임에 미디어가 없으면 `allFrames: true`로 iframe 내부까지 확인합니다.

## 설치 방법 (안드로이드 Vivaldi)

1. `play-pause-current-tab-v1.1.0.zip`을 휴대폰에 저장합니다.
2. Vivaldi 주소창에 `vivaldi://extensions` 입력 → **개발자 모드** 켜기.
3. Vivaldi를 **분할 화면**으로 열고, 파일 관리자에서 zip을 확장 페이지 위로 **끌어다 놓기**.
4. 목록에 **현재 탭 재생/일시정지**가 추가되면 완료.
5. 브라우저 오른쪽 위 퍼즐(확장) 메뉴에서 아이콘을 고정해 두면 한 번에 누르기 편합니다.

## 권한

| 권한 | 이유 |
|---|---|
| `activeTab` | 아이콘을 누른 현재 탭에만 접근 |
| `scripting` | 현재 탭의 `<video>`·`<audio>` 상태 확인 및 재생/일시정지 |

## 파일 구조

```
manifest.json   Manifest V3 정의
background.js   아이콘 클릭 처리 + toggleMediaInFrame() 미디어 토글 로직
icon16.png / icon48.png / icon128.png
play-pause-current-tab-v1.1.0.zip  설치용 압축 파일
```
