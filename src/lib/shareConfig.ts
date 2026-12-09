// 회원 공유 저장소(Firebase Firestore) 연결 정보.
// 웹 앱용 apiKey는 비밀번호가 아니라 앱 식별용 공개값이며, 실제 접근 권한은 Firestore 보안 규칙(docs/firestore.rules)이 정한다.
export const SHARE_CONFIG = { projectId: 'golf-mate-c93e1', apiKey: 'AIzaSyAoG1QtDhLp8jbxGbGA52pcQzzKEWHaEwA', appId: '' };
export const shareEnabled = () => !!(SHARE_CONFIG.projectId && SHARE_CONFIG.apiKey);
/** 스코어카드 AI 판독: Firebase 웹 앱 appId와 콘솔의 AI Logic(Gemini Developer API) 활성화가 필요 */
export const aiEnabled = () => shareEnabled() && !!SHARE_CONFIG.appId;
