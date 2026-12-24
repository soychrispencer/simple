import { GoogleCallbackPage } from '@simple/auth';

export default function GoogleCallbackRoute() {
    return <GoogleCallbackPage appId="simplefans" defaultReturnTo="/studio" newUsersToPanel={false} />;
}
