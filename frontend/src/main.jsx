import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { loadGithubConfig } from "./githubApi.js";
import "./styles.css";

// The saved GitHub settings are needed before the first screen is chosen.
loadGithubConfig()
  .catch((err) => console.warn("settings:", err.message))
  .finally(() =>
    ReactDOM.createRoot(document.getElementById("root")).render(
      <React.StrictMode>
        <App />
      </React.StrictMode>
    )
  );
