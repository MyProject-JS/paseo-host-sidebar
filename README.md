# PC별 사이드바 (paseo-host-sidebar)

Paseo 사이드바의 작업 목록을 PC → 폴더 → 작업 순서로 나눠 보여 주는 플러그인입니다. 휴대폰, 웹, 데스크톱에서 쓸 수 있습니다.

## 설치

Paseo 0.22.4 이상이 필요합니다.

### 앱에서 설치

- **이미 다른 PC에 설치되어 있는 경우(앱 0.23 이상):** `설정 > 플러그인 > PC별 사이드바`에서 원하는 PC 옆의 **설치**를 누릅니다.
- **처음 설치하는 경우:** `설정 > 플러그인`의 메뉴에서 **소스에서 설치**를 고르고 아래 주소를 붙여 넣습니다. 설치할 PC를 고르는 칸이 나오면 이미 설치된 PC는 선택을 해제합니다.

```
git:MyProject-JS/paseo-host-sidebar
```

**설치 불가, (PC 이름)의 로컬 플러그인**이라고 나오면 그 PC가 플러그인을 개발용 폴더에서 실행 중인 상태입니다. 이때는 **소스에서 설치**를 사용합니다.

### 명령으로 설치

```sh
paseo plugin install git:MyProject-JS/paseo-host-sidebar
```

Windows에서 `paseo` 명령을 찾을 수 없다면 PowerShell에서 앱에 들어 있는 실행 파일을 사용합니다.

```powershell
& "$env:LOCALAPPDATA\Programs\Paseo\resources\bin\paseo.cmd" plugin install git:MyProject-JS/paseo-host-sidebar
```

### 설치한 뒤

`설정 > 사이드바 > 사이드바 보기`에서 **PC별 보기**를 선택합니다. 자세한 사용법은 [OVERVIEW.ko.md](OVERVIEW.ko.md)에 있습니다.

### 업데이트

```sh
paseo plugin update paseo-host-sidebar
```

플러그인을 업데이트하면 Paseo가 기기마다 실행 허용을 다시 묻습니다. 허용하지 않으면 기본 사이드바가 표시됩니다.

## 개발

```sh
npm install
npm run typecheck
npm test
```

## English

A Paseo sidebar plugin that groups workspaces by PC, then folder. In the app, open Settings > Plugins, choose the option to install from a source, and paste `git:MyProject-JS/paseo-host-sidebar`. The command above also works. Then choose **By PC** in Settings > Sidebar > Sidebar view. See [OVERVIEW.md](OVERVIEW.md) for details. After an update, each device asks you to allow the plugin again.

## 라이선스

[MIT](LICENSE)
