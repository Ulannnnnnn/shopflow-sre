const amqp = require('amqplib');

async function start() {
    const conn = await amqp.connect(process.env.RABBITMQ_URL);
    const channel = await conn.createChannel();
    const queue = 'order_events';

    await channel.assertQueue(queue, { durable: false });
    console.log(" [*] Notification Service waiting for messages...");

    channel.consume(queue, (msg) => {
        const order = JSON.parse(msg.content.toString());
        console.log(` [x] ALERT: Order #${order.id} received. Sending email to user...`);
        channel.ack(msg);
    }, { noAck: false });
}
start().catch(console.error);