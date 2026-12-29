export const SERVER_URL =
  process.env.BENCH_SERVER_URL ?? "postgres://postgres:devpass@localhost:5432/postgres";
const at = (user: string, password: string) => {
  const url = new URL(SERVER_URL);
  return Object.assign(url, {
    username: user,
    password,
    pathname: `/${process.env.BENCH_DATABASE ?? "dahab_bench"}`,
  }).href;
};
const { username, password } = new URL(SERVER_URL);
export const OWNER_URL = at(username, password);
export const APP_URL = at("dahab_app", "devapp");
