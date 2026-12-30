# PC별 사이드바 (paseo-host-sidebar)

Paseo 사이드바의 작업 목록을 PC → 폴더 → 작업 순서로 나눠 보여 주는 플러그인입니다. 휴대폰, 웹, 데스크톱에서 쓸 수 있습니다.

## 설치

Paseo 0.22.4 이상이 필요합니다.

```sh
paseo plugin install git:MyProject-JS/paseo-host-sidebar
```

설치한 뒤 `설정 > 사이드바 > 사이드바 보기`에서 **PC별 보기**를 선택합니다. 자세한 사용법은 [OVERVIEW.ko.md](OVERVIEW.ko.md)에 있습니다.

플러그인을 업데이트하면 Paseo가 기기마다 실행 허용을 다시 묻습니다. 허용하지 않으면 기본 사이드바가 표시됩니다.

## 개발

```sh
npm install
npm run typecheck
npm test
```

## English

A Paseo sidebar plugin that groups workspaces by PC, then folder. Install it with the command above, then choose **By PC** in Settings > Sidebar > Sidebar view. See [OVERVIEW.md](OVERVIEW.md) for details. After an update, each device asks you to allow the plugin again.

## 라이선스

[MIT](LICENSE)
