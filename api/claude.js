// Both the catch-all route and an exact /api/claude route use workspace authorization.
module.exports=async (req,res)=>(await import('../server/vercel.mjs')).handle(req,res);
