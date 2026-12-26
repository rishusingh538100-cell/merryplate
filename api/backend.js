module.exports=async (req,res)=>(await import('../server/vercel.mjs')).handle(req,res);
