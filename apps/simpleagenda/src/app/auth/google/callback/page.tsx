import { GoogleCallbackPage } from '@simple/auth';

export default function GoogleCallbackRoute() {
    return <GoogleCallbackPage appId="simpleagenda" defaultReturnTo="/panel" />;
}
