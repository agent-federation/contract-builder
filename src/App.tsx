import { useEffect } from "react";
import { createHashRouter, Outlet, RouterProvider, useLocation } from "react-router";
import { Footer, Nav } from "./components/chrome";
import Landing from "./pages/Landing";
import Demo from "./pages/Demo";

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [pathname]);
  return null;
}

function Layout() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <ScrollToTop />
      <Nav />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}

const router = createHashRouter([
  {
    path: "/",
    Component: Layout,
    children: [
      { index: true, Component: Landing },
      { path: "demo", Component: Demo },
    ],
  },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
