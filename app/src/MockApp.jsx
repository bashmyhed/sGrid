import App from "./App";
import AuthProvider from "./context/AuthProvider";
export default function MockApp() {
  return (
    <AuthProvider>
      <p className="bg-navy-900 p-2 text-center text-white">Offline fixture mode · Changes stay in this browser.</p>
      <App />
    </AuthProvider>
  );
}
