# 함께하기(실시간 방) 서버 연결 — Firebase 무료 요금제

GOLF MATE의 '함께하기'는 Firebase Realtime Database(무료 Spark 요금제)를 중계 서버로 씁니다.
서버에는 방 코드에서 만든 해시 경로와 **암호문만** 저장됩니다(방 코드 = 암호 키). 결제 수단 등록은 필요 없습니다.

## 사용자(앱 주인)가 할 일 — 약 10분
1. https://console.firebase.google.com 에 구글 계정으로 로그인 → **프로젝트 추가** → 이름 `golf-mate` → Google 애널리틱스는 **사용 안 함** → 만들기.
2. 왼쪽 메뉴 **빌드 › Realtime Database** → **데이터베이스 만들기** → 위치 **싱가포르(asia-southeast1)** → **잠금 모드로 시작** → 사용 설정.
3. 상단 **규칙** 탭에서 내용을 모두 지우고 아래를 붙여 넣은 뒤 **게시**.
4. **데이터** 탭 위쪽에 보이는 주소(예: `https://golf-mate-xxxx-default-rtdb.asia-southeast1.firebasedatabase.app`)를 Claude에게 알려 주세요.

```json
{
  "rules": {
    ".read": false,
    ".write": false,
    "rooms": {
      "$room": {
        ".read": "$room.length === 24",
        ".write": "$room.length === 24",
        "$node": { ".validate": "$node.matches(/^(meta|cells|members|checks|feed)$/)" }
      }
    },
    "roomsTest": {
      "$room": {
        ".read": "$room.length === 24",
        ".write": "$room.length === 24",
        "$node": { ".validate": "$node.matches(/^(meta|cells|members|checks|feed)$/)" }
      }
    }
  }
}
```
- 방 목록 전체는 읽을 수 없고(`rooms` 자체 읽기 금지), 방 ID(24자 해시)를 아는 기기만 그 방을 읽고 쓸 수 있습니다.
- 실제 앱은 `rooms`, 테스트 앱은 `roomsTest`를 써서 서로 섞이지 않습니다.

## 개발자가 할 일
- `src/ui/liveClient.ts`의 `LIVE_DB_URL`에 위 주소를 넣고 테스트 → 테스트 앱 배포.
- 무료 한도(동시 접속 100, 저장 1GB, 월 10GB 전송)는 골프 모임 용도로 충분합니다. 한도를 넘으면 유료 전환이 아니라 접속이 제한될 뿐입니다(Spark 요금제).
