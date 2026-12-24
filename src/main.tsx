import { createRoot } from 'react-dom/client';
import App from './App';
import Admin from './Admin';
import './styles.css';
createRoot(document.getElementById('root')!).render(location.pathname.replace(/\/$/, '') === '/admin' ? <Admin /> : <App />);
