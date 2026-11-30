const database = db.getSiblingDB("reviewtrust");
const appPassword = typeof process !== "undefined"
  ? process.env.REVIEWTRUST_MONGO_APP_PASSWORD
  : _getEnv("REVIEWTRUST_MONGO_APP_PASSWORD");
database.createUser({
  user: "reviewtrust",
  pwd: appPassword,
  roles: [{ role: "readWrite", db: "reviewtrust" }],
});
