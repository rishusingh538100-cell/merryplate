// The authenticated Node API is the supported backend. A static/serverless deploy
// must not accidentally expose the provider endpoint without workspace authorization.
module.exports=(req,res)=>res.status(503).json({error:'Run MerryPlate with its authenticated Node server and persistent workspace store.'});
