// Where requests are stored. While this is null, the public site takes no requests and
// hides every link to the form; on localhost the pages work in practice mode instead.
//
// To connect it, follow docs/requests.md, then fill in the two values Firebase shows:
//   export const FIREBASE = { projectId: 'my-villa', apiKey: 'AIza…' };
// Both are public by design: they name the project and open nothing. What protects the
// requests is firebase/firestore.rules. Never put a password or a service account key here.
export const FIREBASE = { projectId: 'vizualiz3', apiKey: 'AIzaSyDt6xV1cH6-eoALzyUin4fpZM2CVihoxxo' };
