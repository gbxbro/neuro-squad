import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource/silkscreen/400.css";
import "@fontsource/silkscreen/700.css";
import "@fontsource-variable/pixelify-sans";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/app";
import "./app/styles/global.css";
import { ThemeProvider } from "./shared/lib/theme";

const rootEl = document.getElementById("root");
if (!rootEl) {
	throw new Error("Missing #root element in frontend/index.html");
}

createRoot(rootEl).render(
	<StrictMode>
		<ThemeProvider defaultTheme="system">
			<App />
		</ThemeProvider>
	</StrictMode>,
);
