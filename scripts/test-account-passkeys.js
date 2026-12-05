const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { pathToFileURL } = require("node:url");

const ROOT = path.resolve(__dirname, "..");
const ORIGIN = "https://tobaccoroadgames.com";

async function main() {
  const auth = await import(pathToFileURL(path.join(ROOT, "functions/_lib/account-auth.mjs")).href);
  const client = fs.readFileSync(path.join(ROOT, "assets/js/account.js"), "utf8");
  for (const field of ["clientDataJSON", "attestationObject", "authenticatorData", "signature", "userHandle"]) {
    assert.ok(client.includes(`"${field}"`), `WebAuthn client serializes the ${field} getter explicitly.`);
  }
  assert.ok(!client.includes("Object.entries(credential.response)"), "WebAuthn response serialization does not rely on non-enumerable browser getters.");
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys=ON");
  for (const file of ["007_shared_accounts.sql", "008_token_claim_markers.sql", "085_device_bound_passkeys.sql"]) {
    database.exec(fs.readFileSync(path.join(ROOT, "migrations", file), "utf8"));
  }
  const userId = "passkey-test-user";
  const sessionToken = auth.randomToken();
  const csrfToken = auth.randomToken();
  const now = new Date().toISOString();
  const password = "PasskeyTestPassword123";
  database.prepare("INSERT INTO users (id,email_normalized,status,role,created_at,updated_at) VALUES (?,?, 'active','user',?,?)").run(userId,"passkey@example.test",now,now);
  database.prepare("INSERT INTO password_credentials (user_id,password_hash,created_at,updated_at) VALUES (?,?,?,?)").run(userId,await auth.hashPassword(password,{N:16,r:1,p:1,dkLen:16}),now,now);
  database.prepare("INSERT INTO sessions (id,user_id,token_hash,csrf_token_hash,created_at,expires_at,last_seen_at) VALUES (?,?,?,?,?,?,?)")
    .run("passkey-test-session",userId,await auth.hashToken(sessionToken),await auth.hashToken(csrfToken),now,new Date(Date.now()+3600000).toISOString(),now);
  const env = { TRG_ORDERS: d1(database), PUBLIC_SITE_ORIGIN: ORIGIN };
  const request = (action, body={}) => new Request(`${ORIGIN}/api/auth/passkey/${action}`, {
    method:"POST",headers:{origin:ORIGIN,"content-type":"application/json","x-csrf-token":csrfToken,cookie:`__Host-trg_session=${sessionToken}; trg_account_csrf=${csrfToken}`},body:JSON.stringify(body)
  });
  const noReauth = await auth.handleAccountAuthRequest(request("registration-options"),env);
  assert.equal(noReauth.status,403,"An authenticated session without password reauthentication cannot enroll a new passkey.");
  const wrongReauth = await auth.handleAccountAuthRequest(request("registration-options",{password:"WrongPassword123"}),env);
  assert.equal(wrongReauth.status,403,"Incorrect password reauthentication cannot enroll a passkey.");
  const optionsResponse = await auth.handleAccountAuthRequest(request("registration-options",{password}),env);
  assert.equal(optionsResponse.status,200);
  const registration = await optionsResponse.json();
  assert.equal(registration.options.authenticatorSelection.authenticatorAttachment,"platform");
  assert.equal(registration.options.authenticatorSelection.residentKey,"required");
  assert.equal(registration.options.authenticatorSelection.userVerification,"required");
  assert.equal(registration.options.rp.id,"tobaccoroadgames.com");
  assert.ok(registration.challengeId);
  const invalid = await auth.handleAccountAuthRequest(request("register",{challengeId:registration.challengeId,credential:{}}),env);
  assert.equal(invalid.status,400,"Malformed registration responses are rejected.");
  const replay = await auth.handleAccountAuthRequest(request("register",{challengeId:registration.challengeId,credential:{}}),env);
  assert.equal(replay.status,400,"Registration challenges cannot be replayed.");
  database.prepare("INSERT INTO account_passkeys (credential_id,user_id,public_key,sign_count,transports,display_name,created_at) VALUES (?,?,?,?,?,?,?)")
    .run("remove-test-credential",userId,"AA",0,"[]","test device",now);
  const wrongRemoval = await auth.handleAccountAuthRequest(request("remove",{credentialId:"remove-test-credential",password:"WrongPassword123"}),env);
  assert.equal(wrongRemoval.status,403,"Passkey removal requires the correct account password.");
  const remaining = database.prepare("SELECT COUNT(*) AS count FROM account_passkeys WHERE credential_id=?").get("remove-test-credential");
  assert.equal(remaining.count,1,"An incorrect reauthentication attempt must leave the passkey unchanged.");
  const validRemoval = await auth.handleAccountAuthRequest(request("remove",{credentialId:"remove-test-credential",password}),env);
  assert.equal(validRemoval.status,200,"The account holder may remove a passkey after password reauthentication.");
  const loginResponse=await auth.handleAccountAuthRequest(new Request(`${ORIGIN}/api/auth/passkey/login-options`,{method:"POST",headers:{origin:ORIGIN,"content-type":"application/json"},body:"{}"}),env);
  assert.equal(loginResponse.status,200);
  const loginOptions=await loginResponse.json();
  assert.equal(loginOptions.options.userVerification,"required");
  assert.deepEqual(loginOptions.options.allowCredentials,[]);
  assert.equal(loginOptions.options.rpId,"tobaccoroadgames.com");
  console.log("Device-bound passkey options, one-time challenges, and client serialization checks passed.");
}

function d1(database) {
  return {
    prepare(sql) {
      let values=[];
      const statement={
        bind(...args){values=args;return statement;},
        async first(){return database.prepare(sql).get(...values)||null;},
        async all(){return {results:database.prepare(sql).all(...values)};},
        async run(){const result=database.prepare(sql).run(...values);return {meta:{changes:Number(result.changes)}};}
      };
      return statement;
    }
  };
}

main().catch((error)=>{console.error(error);process.exitCode=1;});
