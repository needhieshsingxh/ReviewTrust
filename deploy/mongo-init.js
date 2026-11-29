const database = db.getSiblingDB("reviewtrust");
database.createUser({
  user: "reviewtrust",
  pwd: process.env.REVIEWTRUST_MONGO_APP_PASSWORD,
  roles: [{ role: "readWrite", db: "reviewtrust" }],
});
