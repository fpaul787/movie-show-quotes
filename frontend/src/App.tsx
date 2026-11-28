import Homepage from "./Homepage";
import LoginPage from "./LoginPage";
import ApiKeysPage from "./ApiKeysPage";
import ProfilePage from "./ProfilePage";
import SignupPage from "./SignupPage";

function App() {
  const path = window.location.pathname.replace(/\/+$/, "");
  if (path === "/login") return <LoginPage />;
  if (path === "/signup") return <SignupPage />;
  if (path === "/profile") return <ProfilePage />;
  if (path === "/profile/api-keys") return <ApiKeysPage />;
  return <Homepage />;
}

export default App;
