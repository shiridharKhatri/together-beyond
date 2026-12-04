import { Button } from '../ui.jsx';
export const ErrorScreen = ({ error, retry }) => <div className="loading" role="alertdialog" aria-labelledby="err"><h2 id="err">{error.title}</h2><p>{error.detail}</p><Button kind="primary" onClick={retry}>{error.retry === 'reload' ? 'Reload' : 'Try again'}</Button></div>;
