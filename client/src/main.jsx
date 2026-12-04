import { createRoot } from 'react-dom/client';
import '@fontsource/alegreya/400.css'; import '@fontsource/alegreya/500-italic.css'; import '@fontsource/alegreya/700.css'; import '@fontsource/alegreya-sans/400.css'; import '@fontsource/alegreya-sans/500.css'; import '@fontsource/alegreya-sans/700.css';
import './styles/base.css'; import './styles/menus.css'; import './styles/hud.css';
import { App } from './App.jsx';
createRoot(document.getElementById('root')).render(<App />);
