# oh-my-marginalia

노래, 영화, TV, 책, 게임, 문장, 짤, 일기, 링크(유튜브·뉴스·블로그)를 Obsidian 노트로 기록하고, 사람·장르·채널·플랫폼·개인 태그로 graph처럼 연결하는 Obsidian 플러그인.

모든 항목은 같은 모양의 **기록(record) 노트** 하나로 저장되고 `type`으로 종류를 구분한다 (Repov의 "카테고리"와 같은 개념). 기록끼리는 **엔티티 노트**(아티스트, 저자, 감독, 배우, 장르, 채널, 사이트, 플랫폼)와 태그를 거쳐 연결된다.

## 개발

```sh
npm install
npm test          # 단위 테스트
npm run lint      # Obsidian 공식 ESLint 규칙 (eslint-plugin-obsidianmd)
npm run build     # main.js 생성
npm run vault -- ~/path/to/vault   # vault에 플러그인 연결 (symlink, 폴더가 없으면 생성)
npm run dev       # watch 빌드
```

연결한 vault를 Obsidian에서 열고 **설정 → 커뮤니티 플러그인 → 제한 모드 해제**를 한 뒤 oh-my-marginalia를 켠다. (Obsidian 1.13.2 이상 필요)

## 사용

- **기록 추가**: 리본 아이콘 또는 명령 팔레트 `기록 추가`. 종류(노래/영화/TV/책/게임/문장/짤/일기/링크)를 고르고 검색하거나 URL을 붙여넣는다. URL은 종류와 상관없이 자동 분류된다 (유튜브·뉴스 → 링크, 넷플릭스 → 영화/TV, 이미지 → 짤).
- **링크**: 유튜브·뉴스·블로그 등 모든 URL. 출처는 `site` 엔티티(YouTube, 한겨레 …), 유튜브는 `channel`도 연결. `format: video | article`로 영상/기사를 구분.
- **게임**: IGDB에서 검색해 `Marginalia/Games/`에 저장. 한국어 제목이 있으면 제목으로 쓰고 원제는 `original`, 개발사는 `developer`, 장르·플랫폼은 엔티티로 연결.
- **짤**: 이미지 URL이나 파일을 `Marginalia/Memes/images`에 저장하고 노트에 임베드.
- **일기**: 날짜별 노트. 그날 기록한 항목들이 `related`로 자동 링크된다.
- **책 속 문장 추가**: 책 노트를 연 상태에서 실행하면 그 책에, 아니면 책을 골라 기록.

## AI (OpenAI)

설정에 OpenAI Secret key를 넣으면 기록을 고를 때 자동으로 추천한다. 칩을 눌러 끄고 켤 수 있고, 켜진 것만 저장된다.

- **태그**: 기존 태그 우선. `tags`(전체, Obsidian이 인식) / `my_tags`(직접 입력) / `ai_tags`(AI 추천)로 저장
- **엔티티**: API가 주지 않은 가수·인물 등을 찾아 기존 속성(`artists`, `people` …)에 합친다. 저장 후 직접 수정 가능
- **같은 대상**: `IU = 아이유`처럼 표기가 다르면 기존 엔티티에 연결하고 별칭에 추가
- **AI 정리**: 1~2문장 요약을 `> [!ai]- AI 정리` 콜아웃으로 저장. 내 메모(`## Memo`)와 분리
- **관련 노트**: 기존 기록 중 관련된 것을 `related`로 연결
- **유튜브 → 노래**: 뮤직비디오 링크면 Spotify에서 같은 곡을 찾아 노래로 기록

**AI로 보내는 데이터는 노트 단위로 정한다.** 저장할 때 "AI 사용"을 끄면 `ai: false`로 저장되고, 그 노트는 AI로 보내지 않으며 이후 다른 기록의 AI 요청(태그·제목 목록)에서도 빠진다. 일기는 기본이 꺼짐. 나중에 속성에서 `ai`를 바꿔도 된다.

## Claude Code 스킬: 대화를 팁으로 저장

Claude Code에서 나눈 대화(명령어, 설정, 해결 방법 …)를 이 플러그인과 같은 형식의 **팁 노트**(`Marginalia/Tips/`)로 vault에 바로 저장한다. Obsidian이 꺼져 있어도 된다.

```sh
claude plugin marketplace add nno0obb/oh-my-marginalia
claude plugin install oh-my-marginalia@oh-my-marginalia
```

Claude Code 안에서는 `/plugin install oh-my-marginalia --marketplace nno0obb/oh-my-marginalia` 한 줄로도 된다.

- 사용: `/oh-my-marginalia:save_claude_session` 또는 "이 세션 marginalia에 저장해줘". 현재 Claude 세션에서 한 일(목표, 명령어, 결정, 결과)을 팁 노트 하나로 정리한다. 제목이나 초점을 같이 적어도 된다 (`/oh-my-marginalia:save_claude_session Redis 비밀번호 변경`).
- vault: Obsidian의 vault 목록에서 oh-my-marginalia가 설치된 vault를 찾는다 (여럿이면 물어본다). 폴더는 플러그인 설정의 저장 폴더를 따른다.
- 태그: 기존 태그를 재사용해 AI 태그를 붙이고, 내 태그에는 `미확인`을 넣는다. 확인한 뒤 지우면 된다.
- 템플릿 폴더(Obsidian 템플릿 설정, 기본 `_templates`)에 `tip_template.md`가 있으면 그 형식을 따른다.
- 전체 다시 태그·링크: `/oh-my-marginalia:relink_all`. 모든 기록 노트(문장 제외)를 한 번 훑어 AI 태그(`ai_tags`, `tags`)를 다시 달고, 기술 스택·주제마다 엔티티 노트(`Entities/<그룹>/`, 영어 제목 + 한글 `aliases`)를 만들어 각 노트의 `## Related`에 주제와 관련 노트를 링크한다. 내 태그(`my_tags`)는 건드리지 않는다.
- 문장 파일 가져오기: `/oh-my-marginalia:save_quotes_from_file <파일> [책 제목]`. 책 속 문장을 모아 적은 파일(문단·코드 블록마다 한 문장, `- 21p` 같은 쪽 표시)을 읽어 문장마다 quote 노트(`Quotes/<책> - @NNN`)로 저장한다. 책 노트가 없으면 만들고, 이미 저장된 문장은 건너뛴다.
- 종류별 기록: `/oh-my-marginalia:<종류> <설명>` — 종류는 `song`, `video`, `book`, `game`, `link`, `meme`, `tip`, `diary`, `quote`. 종류를 정하고 제목과 느낀 점을 문장으로 적으면, 웹에서 확인한 메타데이터(표지, 아티스트·저자·개발사, 날짜 …)와 엔티티·태그를 붙여 플러그인과 같은 형식의 노트로 만든다 (`/oh-my-marginalia:game 스타듀 밸리, 농사짓는 게 이렇게 힐링일 줄이야`). 확인하지 못한 값은 비워 둔다.

## 메타데이터 출처

| 대상 | 출처 | 키 (설정 → API 키, Obsidian 비밀 저장소에 보관) |
|---|---|---|
| 노래 | Spotify Web API (`market=KR`) | Client ID + Client secret ([대시보드](https://developer.spotify.com/dashboard), 앱 소유자 Premium 필요) |
| 책 | 카카오(Daum) 책 검색 | REST API 키 ([카카오 디벨로퍼스](https://developers.kakao.com)) |
| 영화/TV | TMDB (`ko-KR`) | API 읽기 액세스 토큰 또는 API 키 ([themoviedb.org](https://www.themoviedb.org/settings/api)) |
| 게임 | IGDB (Twitch) | Client ID + Client Secret ([Twitch 개발자 콘솔](https://dev.twitch.tv/console), Client Type `Confidential`) |
| 넷플릭스 | 페이지 OpenGraph (+ TMDB 토큰이 있으면 감독·배우·장르 보강) | 없음 |
| 링크 (유튜브) | oEmbed | 없음 |
| 링크 (그 외) | OpenGraph / `<title>` | 없음 |

This product uses the TMDB API but is not endorsed or certified by TMDB.
