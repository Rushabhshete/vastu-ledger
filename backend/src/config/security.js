import "./loadEnv.js";
import { validateSecurity } from "./validateSecurity.js";

// Invalid or missing keys stop module loading before the API can listen.
export default validateSecurity(process.env);
