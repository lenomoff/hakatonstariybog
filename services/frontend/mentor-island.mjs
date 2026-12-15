// INTEGRATION: mentor-island — retain the complete response, route by visible size.
export function isLongReply(reply){
 reply=reply.fullReply||reply;
 const paragraphs=[reply.message,...(reply.questions||[]),...(reply.feedback||[]),...(reply.limits||[]),reply.suggestedNextStep].filter(Boolean);
 return paragraphs.join('\n').length>850||paragraphs.length>6;
}
