// api/webhook.js
export default async function handler(req, res) {
  // 飞书第一次配置时的URL验证
  if (req.method === 'POST' && req.body?.challenge) {
    return res.status(200).json({ challenge: req.body.challenge });
  }
  // 处理飞书发来的消息事件
  if (req.body?.header?.event_type === 'im.message.receive_v1') {
    const event = req.body.event;
    const message = event.message;
    let userMessage = '';
    try {
      const content = JSON.parse(message.content);
      userMessage = content.text || '';
    } catch (e) { /* 忽略解析错误 */ }
    if (!userMessage) return res.status(200).json({});
    // 调用Coze API
    let aiReply = '抱歉，AI服务暂时不可用。';
    try {
      const cozeRes = await fetch('https://api.coze.com/open_api/v2/chat', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${process.env.COZE_TOKEN}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          bot_id: process.env.BOT_ID,
          user_id: 'feishu_' + event.sender.sender_id.user_id,
          query: userMessage,
          stream: false
        })
      });
      const data = await cozeRes.json();
      const answer = data.messages?.find(m => m.type === 'answer');
      if (answer?.content) aiReply = answer.content;
      else if (data.msg) aiReply = `Coze接口错误：${data.msg}`;
    } catch (err) { console.error('Coze API error:', err); }
    // 获取飞书tenant_access_token并回复消息
    const tokenRes = await fetch('https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ app_id: process.env.APP_ID, app_secret: process.env.APP_SECRET })
    });
    const { tenant_access_token } = await tokenRes.json();
    if (!tenant_access_token) return res.status(200).json({});
    let receiveId = event.message.chat_id, msgType = 'chat_id';
    if (event.message.chat_type === 'p2p') {
      receiveId = event.sender.sender_id.user_id;
      msgType = 'receive_id';
    }
    await fetch(`https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=${msgType}`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${tenant_access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ receive_id: receiveId, msg_type: 'text', content: JSON.stringify({ text: aiReply }) })
    });
  }
  res.status(200).json({});
}
